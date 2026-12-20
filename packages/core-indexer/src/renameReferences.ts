import {
  applyBoardMutation,
  applyCalendarMutation,
  applyKanbanMutation,
  extractWikilinks,
  splitFileNameForRename,
  updateContentForFileRename,
  type BoardFile,
  type CalendarFile,
  type KanbanFile,
  type ProjectFileKind,
  type WikilinkOccurrence
} from '@nebula/shared';
import { ProjectIndex } from './indexer';
import { buildLinkResolver, stripArtifactExtension, type LinkResolver } from './resolve';
import type { IndexSourceFile } from './types';

export interface RenameReferencesInput {
  oldPath: string;
  newPath: string;
  sources: readonly IndexSourceFile[];
  calendarRaw: string | null;
}

export interface RenameReferencesTarget {
  path: string;
  kind: ProjectFileKind;
  content: string;
  changed: boolean;
  referenceEdits: number;
}

export interface RenameReferenceFile {
  path: string;
  kind: ProjectFileKind;
  content: string;
  referenceEdits: number;
}

export interface RenameReferencesCalendar {
  raw: string;
  referenceEdits: number;
}

export interface RenameReferencesPlan {
  target: RenameReferencesTarget;
  /** Apenas outros arquivos cujo conteúdo muda por reescrita de referências. */
  files: RenameReferenceFile[];
  calendar: RenameReferencesCalendar | null;
  referenceEdits: number;
  filesWithReferenceEdits: number;
  skipped: number;
}

type ExtensionStyle = 'none' | 'md' | 'json' | 'kanban' | 'board';

interface TextRewriteResult {
  content: string;
  edits: number;
  skipped: number;
}

interface ArtifactRewriteResult {
  content: string;
  edits: number;
}

interface ResolvableDescriptor {
  path: string;
  title: string;
  kind: ProjectFileKind;
}

function baseFileName(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash === -1 ? path : path.slice(slash + 1);
}

function extensionStyle(value: string): ExtensionStyle {
  const lower = value.toLowerCase();
  if (lower.endsWith('.md')) {
    return 'md';
  }
  if (lower.endsWith('.json')) {
    return 'json';
  }
  if (lower.endsWith('.kanban')) {
    return 'kanban';
  }
  if (lower.endsWith('.board')) {
    return 'board';
  }
  return 'none';
}

function formatPathForStyle(path: string, style: ExtensionStyle): string {
  if (style === 'none') {
    return stripArtifactExtension(path);
  }
  if (style === 'kanban' || style === 'board') {
    return path.replace(/\.json$/i, '');
  }
  return path;
}

function formatFileNameForStyle(fileName: string, style: ExtensionStyle): string {
  if (style === 'none') {
    return stripArtifactExtension(fileName);
  }
  if (style === 'kanban' || style === 'board') {
    return fileName.replace(/\.json$/i, '');
  }
  return fileName;
}

function isSafeWikilinkTarget(value: string): boolean {
  return (
    value.length > 0 &&
    value === value.trim() &&
    !/[\[\]|#\r\n\\]/.test(value) &&
    !value.startsWith('/')
  );
}

function resolvesTo(resolve: LinkResolver, target: string, path: string): boolean {
  const clean = target.trim();
  if (clean.length === 0) {
    return false;
  }
  const resolution = resolve(clean);
  return resolution.status === 'resolved' && resolution.targetPath === path;
}

function targetRange(text: string, link: WikilinkOccurrence): { start: number; end: number } | null {
  if (!link.raw.startsWith('[[') || !link.raw.endsWith(']]')) {
    return null;
  }
  const innerStart = link.start + 2;
  const inner = text.slice(innerStart, link.end - 2);
  const pipe = inner.indexOf('|');
  const beforeAlias = pipe === -1 ? inner : inner.slice(0, pipe);
  const hash = beforeAlias.indexOf('#');
  const rawTarget = hash === -1 ? beforeAlias : beforeAlias.slice(0, hash);
  const leading = rawTarget.length - rawTarget.trimStart().length;
  const start = innerStart + leading;
  const end = start + link.target.length;
  if (rawTarget.trim() !== link.target || text.slice(start, end) !== link.target) {
    return null;
  }
  return { start, end };
}

function chooseWikilinkTarget(
  oldTarget: string,
  targetTitle: string,
  newPath: string,
  newResolver: LinkResolver
): string | null {
  if (resolvesTo(newResolver, oldTarget, newPath)) {
    return oldTarget;
  }

  const style = extensionStyle(oldTarget);
  const newFileName = baseFileName(newPath);
  const newBaseName = stripArtifactExtension(newFileName);
  const shortCandidates: string[] = [];
  if (!oldTarget.includes('/')) {
    shortCandidates.push(targetTitle, newBaseName);
    if (style !== 'none') {
      shortCandidates.push(formatFileNameForStyle(newFileName, style));
    }
  }

  const pathCandidates = [formatPathForStyle(newPath, style), newPath];
  const seen = new Set<string>();
  for (const candidate of [...shortCandidates, ...pathCandidates]) {
    if (seen.has(candidate)) {
      continue;
    }
    seen.add(candidate);
    if (!isSafeWikilinkTarget(candidate)) {
      continue;
    }
    if (resolvesTo(newResolver, candidate, newPath)) {
      return candidate;
    }
  }

  return null;
}

function rewriteWikilinks(
  text: string,
  oldResolver: LinkResolver,
  newResolver: LinkResolver,
  oldPath: string,
  newPath: string,
  targetTitle: string
): TextRewriteResult {
  const edits: Array<{ start: number; end: number; insert: string }> = [];
  let skipped = 0;

  for (const link of extractWikilinks(text)) {
    if (!resolvesTo(oldResolver, link.target, oldPath)) {
      continue;
    }
    const replacement = chooseWikilinkTarget(link.target, targetTitle, newPath, newResolver);
    if (replacement === null) {
      skipped += 1;
      continue;
    }
    if (replacement === link.target) {
      continue;
    }
    const range = targetRange(text, link);
    if (range === null) {
      skipped += 1;
      continue;
    }
    edits.push({ ...range, insert: replacement });
  }

  if (edits.length === 0) {
    return { content: text, edits: 0, skipped };
  }

  edits.sort((a, b) => b.start - a.start);
  let content = text;
  for (const edit of edits) {
    content = `${content.slice(0, edit.start)}${edit.insert}${content.slice(edit.end)}`;
  }
  return { content, edits: edits.length, skipped };
}

function structuredReplacement(
  value: string,
  oldResolver: LinkResolver,
  newResolver: LinkResolver,
  oldPath: string,
  newPath: string
): string | null {
  const clean = value.trim();
  if (clean === newPath || !resolvesTo(oldResolver, clean, oldPath)) {
    return null;
  }
  if (!resolvesTo(newResolver, newPath, newPath)) {
    return null;
  }
  return value === newPath ? null : newPath;
}

function rewriteBoard(
  raw: string,
  oldResolver: LinkResolver,
  newResolver: LinkResolver,
  oldPath: string,
  newPath: string,
  targetTitle: string
): TextRewriteResult {
  let edits = 0;
  let skipped = 0;
  let changed = false;

  const next = applyBoardMutation(raw, (board): BoardFile => {
    let boardChanged = false;
    const blocks = board.blocks.map((block) => {
      let updated = block;
      if (block.type === 'text' && typeof block.content === 'string') {
        const result = rewriteWikilinks(
          block.content,
          oldResolver,
          newResolver,
          oldPath,
          newPath,
          targetTitle
        );
        skipped += result.skipped;
        if (result.edits > 0) {
          edits += result.edits;
          boardChanged = true;
          updated = { ...updated, content: result.content };
        }
      }
      if (block.type === 'note-ref' && typeof block.ref === 'string') {
        const replacement = structuredReplacement(
          block.ref,
          oldResolver,
          newResolver,
          oldPath,
          newPath
        );
        if (replacement !== null) {
          edits += 1;
          boardChanged = true;
          updated = { ...updated, ref: replacement };
        }
      }
      return updated;
    });

    changed = boardChanged;
    return boardChanged ? { ...board, blocks } : board;
  });

  if (next === null) {
    return { content: raw, edits: 0, skipped: 0 };
  }
  if (!changed) {
    return { content: raw, edits: 0, skipped };
  }
  return { content: next, edits, skipped };
}

function rewriteKanban(
  raw: string,
  oldResolver: LinkResolver,
  newResolver: LinkResolver,
  oldPath: string,
  newPath: string
): ArtifactRewriteResult {
  let edits = 0;
  let changed = false;

  const next = applyKanbanMutation(raw, (kanban): KanbanFile => {
    const cards = { ...kanban.cards };
    let kanbanChanged = false;
    for (const [cardId, card] of Object.entries(kanban.cards)) {
      if (typeof card.linkedNote !== 'string') {
        continue;
      }
      const replacement = structuredReplacement(
        card.linkedNote,
        oldResolver,
        newResolver,
        oldPath,
        newPath
      );
      if (replacement !== null) {
        cards[cardId] = { ...card, linkedNote: replacement };
        kanbanChanged = true;
        edits += 1;
      }
    }
    changed = kanbanChanged;
    return kanbanChanged ? { ...kanban, cards } : kanban;
  });

  if (next === null || !changed) {
    return { content: raw, edits: 0 };
  }
  return { content: next, edits };
}

function rewriteCalendar(
  raw: string,
  oldResolver: LinkResolver,
  newResolver: LinkResolver,
  oldPath: string,
  newPath: string
): ArtifactRewriteResult {
  let edits = 0;
  let changed = false;

  const next = applyCalendarMutation(raw, (calendar): CalendarFile => {
    const pomodoroSessions = calendar.pomodoroSessions.map((session) => {
      const task = session.task;
      if (task === null) {
        return session;
      }
      const replacement = structuredReplacement(
        task.path,
        oldResolver,
        newResolver,
        oldPath,
        newPath
      );
      if (replacement === null) {
        return session;
      }
      changed = true;
      edits += 1;
      return { ...session, task: { ...task, path: replacement } };
    });
    return changed ? { ...calendar, pomodoroSessions } : calendar;
  });

  if (next === null || !changed) {
    return { content: raw, edits: 0 };
  }
  return { content: next, edits };
}

/**
 * Calcula, sem I/O, todas as alterações de conteúdo decorrentes de renomear ou
 * mover um arquivo do projeto. A resolução anterior identifica as referências;
 * a resolução posterior valida cada substituto antes de o propor.
 */
export function planRenameReferences(input: RenameReferencesInput): RenameReferencesPlan | null {
  const target = input.sources.find((source) => source.path === input.oldPath);
  if (target === undefined || input.oldPath === input.newPath) {
    return null;
  }

  const newFileName = baseFileName(input.newPath);
  const parts = splitFileNameForRename(newFileName, target.kind);
  if (parts === null) {
    return null;
  }

  const titleSynced = updateContentForFileRename(target.content, target.kind, parts.baseName);
  const afterSources = input.sources.map((source) =>
    source.path === input.oldPath
      ? { ...source, path: input.newPath, content: titleSynced.content }
      : source
  );

  const beforeSnapshot = new ProjectIndex(input.sources).getSnapshot();
  const afterSnapshot = new ProjectIndex(afterSources).getSnapshot();
  const descriptors = (files: typeof beforeSnapshot.files): ResolvableDescriptor[] =>
    files.map((file) => ({ path: file.path, title: file.title, kind: file.kind }));
  const oldResolver = buildLinkResolver(descriptors(beforeSnapshot.files));
  const newResolver = buildLinkResolver(descriptors(afterSnapshot.files));
  const targetTitle =
    afterSnapshot.files.find((file) => file.path === input.newPath)?.title ?? parts.baseName;

  const rewriteForKind = (
    kind: ProjectFileKind,
    content: string
  ): { content: string; edits: number; skipped: number } => {
    if (kind === 'note') {
      return rewriteWikilinks(
        content,
        oldResolver,
        newResolver,
        input.oldPath,
        input.newPath,
        targetTitle
      );
    }
    if (kind === 'board') {
      return rewriteBoard(
        content,
        oldResolver,
        newResolver,
        input.oldPath,
        input.newPath,
        targetTitle
      );
    }
    const result = rewriteKanban(
      content,
      oldResolver,
      newResolver,
      input.oldPath,
      input.newPath
    );
    return { ...result, skipped: 0 };
  };

  const targetRewrite = rewriteForKind(target.kind, titleSynced.content);
  const targetContent = targetRewrite.content;
  const files: RenameReferenceFile[] = [];
  let referenceEdits = targetRewrite.edits;
  let filesWithReferenceEdits = targetRewrite.edits > 0 ? 1 : 0;
  let skipped = targetRewrite.skipped;

  for (const source of input.sources) {
    if (source.path === input.oldPath) {
      continue;
    }
    const result = rewriteForKind(source.kind, source.content);
    skipped += result.skipped;
    if (result.edits === 0) {
      continue;
    }
    referenceEdits += result.edits;
    filesWithReferenceEdits += 1;
    files.push({
      path: source.path,
      kind: source.kind,
      content: result.content,
      referenceEdits: result.edits
    });
  }

  let calendar: RenameReferencesCalendar | null = null;
  if (input.calendarRaw !== null) {
    const result = rewriteCalendar(
      input.calendarRaw,
      oldResolver,
      newResolver,
      input.oldPath,
      input.newPath
    );
    if (result.edits > 0) {
      calendar = { raw: result.content, referenceEdits: result.edits };
      referenceEdits += result.edits;
      filesWithReferenceEdits += 1;
    }
  }

  return {
    target: {
      path: input.newPath,
      kind: target.kind,
      content: targetContent,
      changed: targetContent !== target.content,
      referenceEdits: targetRewrite.edits
    },
    files,
    calendar,
    referenceEdits,
    filesWithReferenceEdits,
    skipped
  };
}
