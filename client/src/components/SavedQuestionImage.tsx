type SavedQuestionImageProps = {
  image?: string | null;
  number: number;
};

export const SavedQuestionImage = ({ image, number }: SavedQuestionImageProps) =>
  image ? (
    <img
      src={image}
      alt={`Gambar soal ke-${number}`}
      className="mt-2 max-h-32 max-w-48 border border-slate-200 object-contain"
    />
  ) : null;
