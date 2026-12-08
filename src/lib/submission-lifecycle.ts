import {
  recordValue,
  stringValue,
  type StudentTaskReference,
  type StudentTaskView,
} from './student-task-view.js';
import type { TaskUploadRequirement } from './types.js';

export type SubmissionPdfState = 'unavailable' | 'processing' | 'ready';

export interface SubmissionDetails {
  hasPdf: boolean;
  processingPdf: boolean;
  pdfState: SubmissionPdfState;
  submissionDate?: string;
  taskStatus?: string;
}

/** Raised when the observed submission-details response drifts from its contract. */
export class InvalidSubmissionDetailsError extends Error {
  constructor() {
    super('OnTrack returned malformed submission details.');
    this.name = 'InvalidSubmissionDetailsError';
  }
}

export interface SubmissionFileInput {
  key?: string;
  localPath: string;
  size: number;
}

export interface PreparedSubmissionFile {
  key: string;
  localPath: string;
  size: number;
}

export interface PreparedSubmission {
  reference: StudentTaskReference;
  files: PreparedSubmissionFile[];
}

export type SubmissionAttemptState =
  | 'prepared'
  | 'uploading'
  | 'accepted'
  | 'succeeded'
  | 'failed'
  | 'unknown'
  | 'cancelled';

export interface SubmissionJournalEntry {
  operationId: string;
  taskDefinitionId: number;
  state: SubmissionAttemptState;
  at: string;
  slotKeys: string[];
  outcomeCode:
    | 'preflight_complete'
    | 'request_dispatched'
    | 'response_accepted'
    | 'submission_observed'
    | 'server_rejected'
    | 'outcome_unknown'
    | 'cancelled_before_dispatch';
}

export interface SubmissionAttempt {
  operationId: string;
  prepared: PreparedSubmission;
  state: SubmissionAttemptState;
  journal: SubmissionJournalEntry[];
}

export type SubmissionAttemptEvent =
  | { type: 'upload_started'; at: string }
  | { type: 'upload_accepted'; at: string }
  | { type: 'submission_observed'; at: string }
  | { type: 'upload_rejected'; at: string }
  | { type: 'upload_outcome_unknown'; at: string }
  | { type: 'cancel'; at: string };

function booleanValue(value: unknown): boolean {
  return value === true;
}

function hasOwnField(record: Record<string, unknown>, field: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, field);
}

function strictRecordValue(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new InvalidSubmissionDetailsError();
  }
  return value as Record<string, unknown>;
}

function strictAliasedBoolean(
  record: Record<string, unknown>,
  snakeCase: string,
  camelCase: string,
): boolean {
  const fields = [snakeCase, camelCase].filter((field) => hasOwnField(record, field));
  if (fields.length === 0) {
    throw new InvalidSubmissionDetailsError();
  }
  const values = fields.map((field) => record[field]);
  if (values.some((value) => typeof value !== 'boolean')) {
    throw new InvalidSubmissionDetailsError();
  }
  const [first, ...rest] = values as boolean[];
  if (rest.some((value) => value !== first)) {
    throw new InvalidSubmissionDetailsError();
  }
  return first;
}

function strictAliasedOptionalString(
  record: Record<string, unknown>,
  snakeCase: string,
  camelCase: string,
  maxLength: number,
): string | undefined {
  const fields = [snakeCase, camelCase].filter((field) => hasOwnField(record, field));
  if (fields.length === 0) {
    return undefined;
  }
  const values = fields.map((field) => {
    const value = record[field];
    if (value === null || value === undefined) {
      return undefined;
    }
    if (typeof value !== 'string') {
      throw new InvalidSubmissionDetailsError();
    }
    if (/[\u0000-\u001f\u007f]/u.test(value)) {
      throw new InvalidSubmissionDetailsError();
    }
    const normalized = value.trim();
    if (!normalized || normalized.length > maxLength) {
      throw new InvalidSubmissionDetailsError();
    }
    return normalized;
  });
  const [first, ...rest] = values;
  if (rest.some((value) => value !== first)) {
    throw new InvalidSubmissionDetailsError();
  }
  return first;
}

function uploadRequirements(view: StudentTaskView): TaskUploadRequirement[] {
  const requirements =
    view.definition.uploadRequirements ?? view.definition.upload_requirements;
  if (!Array.isArray(requirements)) {
    return [];
  }
  return requirements.filter(
    (requirement): requirement is TaskUploadRequirement =>
      recordValue(requirement) !== undefined,
  );
}

function requirementKeys(view: StudentTaskView): string[] {
  return uploadRequirements(view).map((requirement, index) => {
    return stringValue(requirement.key) ?? `file${index}`;
  });
}

export function parseSubmissionDetails(payload: unknown): SubmissionDetails {
  const record = recordValue(payload);
  if (!record) {
    throw new Error('Submission details must be an object.');
  }

  const hasPdf = booleanValue(record.has_pdf ?? record.hasPdf);
  const processingPdf = booleanValue(
    record.processing_pdf ?? record.processingPdf,
  );
  return {
    hasPdf,
    processingPdf,
    pdfState: processingPdf ? 'processing' : hasPdf ? 'ready' : 'unavailable',
    submissionDate:
      stringValue(record.submission_date) ??
      stringValue(record.submissionDate),
    taskStatus:
      stringValue(record.task_status) ?? stringValue(record.taskStatus),
  };
}

/** Strict contract parser for machine callers; malformed remote data never becomes a false status. */
export function parseStrictSubmissionDetails(payload: unknown): SubmissionDetails {
  const record = strictRecordValue(payload);
  const hasPdf = strictAliasedBoolean(record, 'has_pdf', 'hasPdf');
  const processingPdf = strictAliasedBoolean(
    record,
    'processing_pdf',
    'processingPdf',
  );
  return {
    hasPdf,
    processingPdf,
    pdfState: processingPdf ? 'processing' : hasPdf ? 'ready' : 'unavailable',
    submissionDate: strictAliasedOptionalString(
      record,
      'submission_date',
      'submissionDate',
      128,
    ),
    taskStatus: strictAliasedOptionalString(
      record,
      'task_status',
      'taskStatus',
      80,
    ),
  };
}

/** True only when a read-only status response proves that a submission exists. */
export function isSubmissionObserved(details: SubmissionDetails): boolean {
  //@ verify
  //@ ensures details.hasPdf || details.processingPdf || details.submissionDate !== undefined ==> \result
  //@ ensures details.taskStatus === undefined && !details.hasPdf && !details.processingPdf && details.submissionDate === undefined ==> !\result
  return (
    details.hasPdf ||
    details.processingPdf ||
    details.submissionDate !== undefined ||
    [
      'submitted',
      'processing',
      'ready_for_feedback',
      'need_help',
      'complete',
      'discuss',
    ].includes(
      details.taskStatus?.trim().toLowerCase() ?? '',
    )
  );
}

/**
 * A first upload may create the submission. Uploading replacement files is only
 * valid after the read-only status contract proves an existing submission.
 */
export function validateSubmissionMode(
  mode: 'upload' | 'upload-new-files',
  details: SubmissionDetails,
): void {
  if (mode === 'upload-new-files' && !isSubmissionObserved(details)) {
    throw new Error(
      'upload-new-files requires an existing submission confirmed by submission status.',
    );
  }
}

function validateFileInputs(inputs: SubmissionFileInput[]): void {
  if (inputs.length === 0) {
    throw new Error('At least one evidence file is required.');
  }

  for (const input of inputs) {
    if (!input.localPath.trim()) {
      throw new Error('Evidence file path cannot be empty.');
    }
    if (!Number.isFinite(input.size) || input.size < 0) {
      throw new Error('Evidence file size must be a non-negative number.');
    }
  }
}

export function prepareSubmission(
  view: StudentTaskView,
  inputs: SubmissionFileInput[],
): PreparedSubmission {
  validateFileInputs(inputs);
  const keys = requirementKeys(view);
  const explicit = new Map<string, SubmissionFileInput>();
  const queued: SubmissionFileInput[] = [];

  for (const input of inputs) {
    const key = stringValue(input.key);
    if (!key) {
      queued.push({ ...input });
      continue;
    }
    if (explicit.has(key)) {
      throw new Error(`Duplicate evidence slot "${key}".`);
    }
    if (keys.length > 0 && !keys.includes(key)) {
      throw new Error(`Unknown evidence slot "${key}".`);
    }
    explicit.set(key, { ...input, key });
  }

  if (keys.length > 0 && inputs.length !== keys.length) {
    throw new Error(
      `This task expects ${keys.length} evidence file(s), but received ${inputs.length}.`,
    );
  }

  const orderedKeys =
    keys.length > 0
      ? keys
      : inputs.map((input, index) => stringValue(input.key) ?? `file${index}`);
  const remainingKeys = orderedKeys.filter((key) => !explicit.has(key));
  if (remainingKeys.length !== queued.length) {
    throw new Error('Unable to map evidence files to required slots.');
  }

  let queueIndex = 0;
  return {
    reference: { ...view.reference },
    files: orderedKeys.map((key) => {
      const file = explicit.get(key) ?? queued[queueIndex++];
      return {
        key,
        localPath: file.localPath,
        size: file.size,
      };
    }),
  };
}

/** The part of an attempt a journal entry is derived from. */
interface JournalSubject {
  operationId: string;
  prepared: PreparedSubmission;
}

function journalEntry(
  attempt: JournalSubject,
  state: SubmissionAttemptState,
  at: string,
  outcomeCode: SubmissionJournalEntry['outcomeCode'],
): SubmissionJournalEntry {
  //@ verify
  //@ ensures \result.state === state && \result.at === at && \result.outcomeCode === outcomeCode
  //@ ensures \result.operationId === attempt.operationId && \result.slotKeys.length === attempt.prepared.files.length
  return {
    operationId: attempt.operationId,
    taskDefinitionId: attempt.prepared.reference.taskDefinitionId,
    state,
    at,
    slotKeys: attempt.prepared.files.map((file) => file.key),
    outcomeCode,
  };
}

export function createSubmissionAttempt(
  prepared: PreparedSubmission,
  options: { operationId: string; at: string },
): SubmissionAttempt {
  if (!options.operationId.trim()) {
    throw new Error('Submission operation id is required.');
  }
  return {
    operationId: options.operationId,
    prepared: {
      reference: { ...prepared.reference },
      files: prepared.files.map((file) => ({ ...file })),
    },
    state: 'prepared',
    journal: [
      journalEntry(
        { operationId: options.operationId, prepared },
        'prepared',
        options.at,
        'preflight_complete',
      ),
    ],
  };
}

function withTransition(
  attempt: SubmissionAttempt,
  state: SubmissionAttemptState,
  at: string,
  outcomeCode: SubmissionJournalEntry['outcomeCode'],
): SubmissionAttempt {
  //@ verify
  //@ ensures \result.state === state && \result.operationId === attempt.operationId && \result.prepared === attempt.prepared
  //@ ensures \result.journal.length === attempt.journal.length + 1
  //@ ensures forall(k: nat, k < attempt.journal.length ==> \result.journal[k] === attempt.journal[k])
  //@ ensures \result.journal[attempt.journal.length].state === state
  return {
    ...attempt,
    state,
    journal: [
      ...attempt.journal.map((entry) => ({
        ...entry,
        slotKeys: [...entry.slotKeys],
      })),
      journalEntry(
        { operationId: attempt.operationId, prepared: attempt.prepared },
        state,
        at,
        outcomeCode,
      ),
    ],
  };
}

export function transitionSubmissionAttempt(
  attempt: SubmissionAttempt,
  event: SubmissionAttemptEvent,
): SubmissionAttempt {
  //@ verify
  //@ requires (event.type === 'cancel' || event.type === 'upload_started') ==> attempt.state === 'prepared'
  //@ requires event.type === 'submission_observed' ==> attempt.state === 'accepted'
  //@ requires (event.type === 'upload_accepted' || event.type === 'upload_rejected' || event.type === 'upload_outcome_unknown') ==> attempt.state === 'uploading'
  //@ ensures \result.journal.length === attempt.journal.length + 1
  //@ ensures \result.journal[attempt.journal.length].state === \result.state
  //@ ensures \result.operationId === attempt.operationId && \result.prepared === attempt.prepared
  //@ ensures event.type === 'cancel' ==> \result.state === 'cancelled'
  //@ ensures event.type === 'upload_started' ==> \result.state === 'uploading'
  //@ ensures event.type === 'upload_accepted' ==> \result.state === 'accepted'
  //@ ensures event.type === 'upload_rejected' ==> \result.state === 'failed'
  //@ ensures event.type === 'upload_outcome_unknown' ==> \result.state === 'unknown'
  //@ ensures event.type === 'submission_observed' ==> \result.state === 'succeeded'
  //@ ensures \result.state !== 'prepared' && \result.state !== attempt.state
  if (event.type === 'cancel') {
    if (attempt.state !== 'prepared') {
      throw new Error('A submission cannot be cancelled after dispatch.');
    }
    return withTransition(
      attempt,
      'cancelled',
      event.at,
      'cancelled_before_dispatch',
    );
  }

  if (event.type === 'upload_started') {
    if (attempt.state !== 'prepared') {
      throw new Error(`Cannot dispatch a submission in state "${attempt.state}".`);
    }
    return withTransition(
      attempt,
      'uploading',
      event.at,
      'request_dispatched',
    );
  }

  if (event.type === 'submission_observed') {
    if (attempt.state !== 'accepted') {
      throw new Error(
        `Cannot confirm a submission observation in state "${attempt.state}".`,
      );
    }
    return withTransition(
      attempt,
      'succeeded',
      event.at,
      'submission_observed',
    );
  }

  if (attempt.state !== 'uploading') {
    throw new Error(
      `Cannot record an upload result in state "${attempt.state}".`,
    );
  }

  if (event.type === 'upload_accepted') {
    return withTransition(
      attempt,
      'accepted',
      event.at,
      'response_accepted',
    );
  }

  return event.type === 'upload_rejected'
    ? withTransition(attempt, 'failed', event.at, 'server_rejected')
    : withTransition(attempt, 'unknown', event.at, 'outcome_unknown');
}
