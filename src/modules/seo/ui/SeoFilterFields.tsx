"use client";

import InputAdornment from "@mui/material/InputAdornment";
import TextField from "@mui/material/TextField";
import { ACTION_ICONS, type ActionIconName } from "@/shared/ui/action-icons";

type Option = { value: string; label: string };
type Select = { label: string; value: string; options: readonly Option[] };
type Text = { label: string; value: string; maxLength: number };

const GLYPH_SX = { fontSize: 20, color: "text.secondary" } as const;

function startGlyph(name: ActionIconName) {
  const Glyph = ACTION_ICONS[name];
  return (
    <InputAdornment position="start">
      <Glyph aria-hidden="true" sx={GLYPH_SX} />
    </InputAdornment>
  );
}

/**
 * «SEO»'s filter fields, inside the page's GET form (the newsletter's `SubscriberListFields` shape, §550): a client component only
 * because a field wears its glyph, and an icon element may not cross the server/client boundary (§370); the glyphs are asked of
 * the registry by name (§318). Text boxes, **native** selects and native date fields, drawn on the server, so the form works
 * before hydration and with JavaScript off; every prop is a string.
 */
export default function SeoFilterFields({
  search,
  searchOp,
  page,
  pageOp,
  country,
  device,
  from,
  to,
}: {
  search: Text;
  searchOp: Select;
  page: Text;
  pageOp: Select;
  country: Select;
  device: Select;
  from: { label: string; value: string; min: string; max: string };
  to: { label: string; value: string; min: string; max: string };
}) {
  const select = (field: Select, name: string, sx: object) => (
    <TextField
      select
      size="small"
      name={name}
      id={`seo-${name}`}
      label={field.label}
      defaultValue={field.value}
      slotProps={{ select: { native: true }, inputLabel: { shrink: true }, input: { startAdornment: startGlyph("filter") } }}
      sx={sx}
    >
      {field.options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </TextField>
  );
  const text = (field: Text, name: string) => (
    <TextField
      size="small"
      name={name}
      id={`seo-${name}`}
      type="search"
      label={field.label}
      defaultValue={field.value}
      autoComplete="off"
      slotProps={{ htmlInput: { maxLength: field.maxLength }, inputLabel: { shrink: true }, input: { startAdornment: startGlyph("search") } }}
      sx={{ minWidth: 200, flex: "2 1 220px" }}
    />
  );
  const day = (field: { label: string; value: string; min: string; max: string }, name: string) => (
    <TextField
      size="small"
      name={name}
      id={`seo-${name}`}
      type="date"
      label={field.label}
      defaultValue={field.value}
      slotProps={{ htmlInput: { min: field.min, max: field.max }, inputLabel: { shrink: true } }}
      sx={{ minWidth: 160, flex: "1 1 160px", maxWidth: { sm: 200 } }}
    />
  );
  const OP_SX = { minWidth: 150, flex: "1 1 150px", maxWidth: { sm: 190 } };
  const SELECT_SX = { minWidth: 170, flex: "1 1 170px", maxWidth: { sm: 240 } };

  return (
    <>
      {text(search, "q")}
      {select(searchOp, "qop", OP_SX)}
      {text(page, "p")}
      {select(pageOp, "pop", OP_SX)}
      {select(country, "country", SELECT_SX)}
      {select(device, "device", SELECT_SX)}
      {day(from, "from")}
      {day(to, "to")}
    </>
  );
}
