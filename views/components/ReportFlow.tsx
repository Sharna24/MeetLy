import { useEffect, useState } from 'react';
import { ReportCreated, ReportTarget } from '../../models/types/reports';
import BlockPromptModal from './BlockPromptModal';
import ReportModal from './ReportModal';

interface Props {
  target: ReportTarget | null;
  onClose: () => void;
  // Called after the user chooses Block in the second popup, so the screen can refresh.
  onBlocked?: (userId: string) => void;
}

// Small wrapper that shows ReportModal, then (after a successful submit) BlockPromptModal.
// Chat and Pokes both use this so the two-step flow behaves the same everywhere (and any
// future post/feed screen can reuse it unchanged).
export default function ReportFlow({ target, onClose, onBlocked }: Props) {
  const [submitted, setSubmitted] = useState<ReportCreated | null>(null);
  const [submittedFor, setSubmittedFor] = useState<ReportTarget | null>(null);

  // Parent closed the flow or opened a different item: drop the leftover step.
  useEffect(() => {
    if (!target) {
      setSubmitted(null);
      setSubmittedFor(null);
    }
  }, [target]);

  if (submitted && submittedFor) {
    const name = submitted.accused?.name || submitted.accused?.email || submittedFor.accusedName;
    const finish = () => {
      setSubmitted(null);
      setSubmittedFor(null);
      onClose();
    };
    return (
      <BlockPromptModal
        username={name}
        userId={submittedFor.accusedId}
        onClose={finish}
        onBlocked={(userId) => {
          finish();
          onBlocked?.(userId);
        }}
      />
    );
  }

  if (!target) return null;
  return (
    <ReportModal
      target={target}
      onClose={onClose}
      onSubmitted={(result) => {
        setSubmittedFor(target);
        setSubmitted(result);
      }}
    />
  );
}
