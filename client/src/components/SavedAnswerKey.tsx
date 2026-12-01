type SavedAnswerKeyProps = {
  questionId: number;
  options: Record<'A' | 'B' | 'C' | 'D', string>;
  correct: 'A' | 'B' | 'C' | 'D';
  disabled: boolean;
  onChange: (correct: 'A' | 'B' | 'C' | 'D') => void;
};

export const SavedAnswerKey = ({ questionId, options, correct, disabled, onChange }: SavedAnswerKeyProps) => (
  <fieldset className="mt-3 grid gap-2 sm:grid-cols-2" disabled={disabled}>
    <legend className="sr-only">Pilihan dan kunci soal tersimpan</legend>
    {(['A', 'B', 'C', 'D'] as const).map((option) => (
      <label key={option} className={`flex min-h-11 cursor-pointer items-center gap-2 border px-3 py-2 text-xs ${correct === option ? 'border-emerald-300 bg-emerald-50 font-semibold text-emerald-900' : 'border-slate-200 bg-white text-slate-700'}`}>
        <input
          type="radio"
          name={`answer-key-${questionId}`}
          value={option}
          checked={correct === option}
          onChange={() => onChange(option)}
          className="accent-emerald-700"
        />
        <span className="font-semibold">{option}.</span>
        <span>{options[option]}</span>
        {correct === option && <span className="ml-auto text-[10px] uppercase">Kunci</span>}
      </label>
    ))}
  </fieldset>
);
