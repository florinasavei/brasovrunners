import HelpOutlineIcon from "@mui/icons-material/HelpOutlineOutlined";
import NotesIcon from "@mui/icons-material/Notes";
import type { TrainingLog } from "@/db/schema/training";
import type { Locale } from "@/i18n/routing";
import type { WorkoutKind } from "../fields";
import type { TrainingWords } from "../workout-words";
import FactLine, { DoneLine, EffortLine } from "./FactLine";
import ReplyBox from "./ReplyBox";
import { SaidAt } from "./When";

/** What one of the coach's people says of a workout (§1194): what they ran, how it felt, their line and the box to answer in; or, its day gone by, that they said nothing. */
export default function RunnersWord({ kind, log, past, name, readerId, back, locale, t }: { kind: WorkoutKind; log: TrainingLog | undefined; past: boolean; name: string; readerId: string; back: Readonly<Record<string, string>>; locale: Locale; t: TrainingWords }) {
  if (!log) {
    return past ? (
      <FactLine glyph={HelpOutlineIcon} quiet>
        {t("state.open")}
      </FactLine>
    ) : null;
  }
  return (
    <>
      <DoneLine kind={kind} done={log} locale={locale} />
      <EffortLine effort={log.effort} theirs={locale} t={t} />
      {log.note && (
        <FactLine glyph={NotesIcon} testId="training-their-word">
          <b>{name}:</b> {log.note}
          <SaidAt at={log.updatedAt} locale={locale} />
        </FactLine>
      )}
      <ReplyBox log={log} name={name} readerId={readerId} back={back} locale={locale} t={t} />
    </>
  );
}
