import TranslateIcon from "@mui/icons-material/Translate";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { FOLD_GLYPH_SX, PUBLIC_FOLD_SX } from "@/shared/ui/disclosure";
import type { TrainingWords } from "../workout-words";

/**
 * A coach writes in Romanian and the save translates (`fillEnglish`, §1162), so the English boxes stand closed (§1194): what is in them is read on
 * the fold itself, so a title changed in Romanian alone is seen. A refusal that names one of them opens it.
 */
export default function EnglishFold({ title, children, t }: { title: string | undefined; children: ReactNode; t: TrainingWords }) {
  return (
    <Box component="details" sx={PUBLIC_FOLD_SX} data-testid="in-english">
      <Typography component="summary" sx={{ overflowWrap: "anywhere" }}>
        <TranslateIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
        {title ? t("form.english", { title }) : t("form.englishEmpty")}
      </Typography>
      <Box sx={{ display: "grid", gap: 2, pt: 1 }}>{children}</Box>
    </Box>
  );
}
