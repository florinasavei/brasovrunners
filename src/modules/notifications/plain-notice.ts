import { type SubjectTag, tagSubject } from "./domain/subject-tags";

/** What the platform tells its own people, before it is a message: a subject and a few plain paragraphs. */
export type NoticeWords = { subject: string; paragraphs: string[] };

/** A notice as a plain message: the subject behind its tags (§786), the paragraphs as text, and as escaped HTML. */
export function plainNotice(tags: readonly SubjectTag[], { subject, paragraphs }: NoticeWords): { subject: string; text: string; html: string } {
  const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  return {
    subject: tagSubject(tags, subject),
    text: paragraphs.join("\n\n"),
    html: paragraphs.map((paragraph) => `<p>${escape(paragraph)}</p>`).join(""),
  };
}
