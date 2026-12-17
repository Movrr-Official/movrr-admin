import { render } from "@react-email/render";
import { expect, it } from "vitest";
import { feedbackReplyContent } from "@/emails/feedback-reply";

it.each(["en", "nl"] as const)(
  "renders safe branded %s feedback with a text fallback",
  async (locale) => {
    const message =
      "A & B\r\n\r\n<img src=x>\nhttps://movrr.nl/" + "a".repeat(160);
    const { react, subject, text } = feedbackReplyContent({ locale, message });
    const html = await render(react);
    expect(html).toContain('lang="' + locale + '"');
    expect(subject).toBe(
      locale === "nl" ? "Je feedback over MOVRR" : "Your feedback on MOVRR",
    );
    expect(html).toContain(subject);
    expect(html).toContain("A &amp; B");
    expect(html).toMatch(/<br\s*\/?>\s*<br\s*\/?>/);
    expect(html).toContain("&lt;img src=x&gt;");
    expect(html).not.toContain("<img src=x>");
    expect(html).toContain("overflow-wrap:anywhere");
    expect(text).toContain(message);
    for (const part of [html, text]) {
      expect(part).toContain(
        locale === "nl"
          ? "Beantwoord dan deze e-mail"
          : "You can reply to this email",
      );
    }
  },
);
