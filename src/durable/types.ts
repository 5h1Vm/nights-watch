export type StepFn = () => Promise<void>;

export interface Step {
  name: string;
  fn: StepFn;
}

export interface Job {
  name: string;
  steps: Step[];
}

export interface JournalEntry {
  stepName: string;
  timestamp: number;
}