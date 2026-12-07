"use client";

import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import type { SvgIconProps } from "@mui/material/SvgIcon";
import type { ComponentType } from "react";

/**
 * A small chip that is a button, inside a 44-pixel target: `ChipLink`'s look for a choice made in the page itself, which hides
 * what the server drew rather than asks for another page — «Cronologie»'s filters (§1083). Pressed, it is filled in the brand
 * colour, as the filter in force, and says so with `aria-pressed`. Its glyph before the words (§521), handed in as the icon
 * component itself, one file per glyph (§90), as `PressButton`'s. The chip is a `<span>`, as a button's content must be.
 */
export default function ChipPress({
  icon: Glyph,
  label,
  pressed,
  onPress,
}: {
  icon: ComponentType<SvgIconProps>;
  label: string;
  pressed: boolean;
  onPress: () => void;
}) {
  return (
    <Box
      component="button"
      type="button"
      aria-pressed={pressed}
      onClick={onPress}
      sx={{ display: "inline-flex", alignItems: "center", minHeight: 44, p: 0, border: 0, background: "none", color: "inherit", font: "inherit", cursor: "pointer" }}
    >
      <Chip component="span" size="small" icon={<Glyph aria-hidden="true" />} label={label} color={pressed ? "primary" : "default"} variant={pressed ? "filled" : "outlined"} />
    </Box>
  );
}
