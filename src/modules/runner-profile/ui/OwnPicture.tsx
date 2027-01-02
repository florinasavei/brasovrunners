import DeleteIcon from "@mui/icons-material/Delete";
import Box from "@mui/material/Box";
import { putOwnPictureAction, takeOffOwnPictureAction } from "@/app/[locale]/runners/actions";
import type { Locale } from "@/i18n/routing";
import type { RaceWords } from "@/modules/member-races/words";
import Initials from "@/shared/ui/Initials";
import SubmitButton from "@/shared/ui/SubmitButton";
import OwnPicturePick from "./OwnPicturePick";

/** «Poza mea» of «Setări» (§1196): how it looks now, one press to choose another, one to take it off. The words of a picture are a race's own (`RacePictureField`). */
export default function OwnPicture({ name, picture, kept, locale, t }: { name: string; picture: string | null; /** What is said once it is on. */ kept: string; locale: Locale; t: RaceWords }) {
  return (
    <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 1.5, rowGap: 1, mt: 0.5 }} data-testid="own-picture">
      <Initials of={name} picture={picture} size="large" />
      <OwnPicturePick
        action={putOwnPictureAction}
        has={picture !== null}
        locale={locale}
        words={{ pick: t(picture === null ? "form.pictureChoose" : "form.pictureChange"), busy: t("form.pictureBusy"), kept, failed: t("form.pictureFailed"), tooMany: t("form.pictureTooMany"), help: t("form.pictureHelp") }}
      />
      {picture !== null && (
        <form action={takeOffOwnPictureAction}>
          <input type="hidden" name="uiLocale" value={locale} />
          <SubmitButton label={t("form.pictureRemove")} pendingLabel={t("saving")} variant="text" size="medium">
            <DeleteIcon />
          </SubmitButton>
        </form>
      )}
    </Box>
  );
}
