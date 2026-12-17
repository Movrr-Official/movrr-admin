import { Fragment } from "react";
import { BaseEmail, Paragraph } from "./_components/base-email";

type FeedbackReplyProps = { message: string; locale: "en" | "nl" };

const copy = {
  en: {
    title: "Your feedback on MOVRR",
    intro: "Thanks for taking the time to share your experience with us.",
    footer:
      "You can reply to this email to continue the conversation with the MOVRR team.",
  },
  nl: {
    title: "Je feedback over MOVRR",
    intro:
      "Bedankt dat je de tijd hebt genomen om je ervaring met ons te delen.",
    footer:
      "Wil je nog iets kwijt aan het MOVRR-team? Beantwoord dan deze e-mail.",
  },
};

export default function FeedbackReplyEmail({
  message,
  locale,
}: FeedbackReplyProps) {
  const { title, intro, footer } = copy[locale];
  return (
    <BaseEmail
      locale={locale}
      previewText={intro}
      title={title}
      intro={intro}
      footerNote={footer}
    >
      <Paragraph>
        <span style={{ overflowWrap: "anywhere", wordBreak: "break-word" }}>
          {message.split(/\r\n?|\n/).map((line, index) => (
            <Fragment key={index}>
              {index > 0 && <br />}
              {line}
            </Fragment>
          ))}
        </span>
      </Paragraph>
    </BaseEmail>
  );
}

export function feedbackReplyContent(props: FeedbackReplyProps) {
  const { title, intro, footer } = copy[props.locale];
  return {
    subject: title,
    react: <FeedbackReplyEmail {...props} />,
    text: [intro, props.message, footer].join("\n\n"),
  };
}
