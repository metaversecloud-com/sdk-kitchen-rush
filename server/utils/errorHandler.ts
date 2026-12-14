// Request fields that help debugging without identifying a player. Never add
// interactiveNonce, displayName, username, profileId or visitorId here.
const SAFE_REQUEST_FIELDS = [
  "urlSlug",
  "assetId",
  "uniqueName",
  "sceneDropId",
  "webhookType",
  "analyticName",
  "badgeName",
];

const pickSafeFields = (source: any) => {
  const picked: Record<string, unknown> = {};
  for (const key of SAFE_REQUEST_FIELDS) {
    if (source?.[key] !== undefined && source[key] !== "") picked[key] = source[key];
  }
  return picked;
};

/**
 * One-line summary of an SDK/Axios error: status, SDK method and the API's own
 * message. Never the stack, the request config or an HTML response body.
 */
export const describeError = (error: any) => {
  const source = error?.originalError ?? error;
  const status = error?.status ?? source?.status ?? source?.response?.status;
  let message: string =
    typeof error === "string"
      ? error
      : source?.data?.errors?.[0]?.message || error?.message || source?.message || String(error);
  if (/<\s*(!doctype|html|head|title|body|h1)\b/i.test(message)) message = "non-JSON (HTML) response";
  return {
    status,
    sdkMethod: source?.sdkMethod,
    message: message.slice(0, 300),
  };
};

// Outcomes caused by the player's state rather than by the app:
// - 401 "Invalid session token": the visitor's session expired.
// - 404 "No user ID found for this visitor": a guest without an account cannot
//   hold badges.
// 401 "Please enter a valid world URL" is NOT here: in prod it comes from
// requests where urlSlug is the string "undefined", which is a real problem.
const getRejectionReason = (error: any) => {
  const { status, message } = describeError(error);
  if (status === 401 && /invalid session token/i.test(message)) return "session expired";
  if (status === 404 && /no user id found/i.test(message)) return "visitor has no user account";
  return null;
};

export const errorHandler = ({
  error,
  functionName,
  message,
  req,
  res,
}: {
  error: any;
  functionName: string;
  message: string;
  req?: any;
  res?: any;
}) => {
  try {
    if (process.env.NODE_ENV === "development") console.error("❌ Error:", error);

    const reason = getRejectionReason(error);
    if (reason) {
      console.info(JSON.stringify({ level: "info", event: "rejected", functionName, reason }));
    } else {
      console.error(
        JSON.stringify({
          errorContext: {
            message,
            functionName,
          },
          requestContext: {
            requestId: req?.id,
            ...pickSafeFields(req?.query),
            ...pickSafeFields(req?.body),
          },
          error: describeError(error),
        }),
      );
    }

    if (res && !res.headersSent) return res.status(error.status || 500).send({ error, message, success: false });
    return { error };
  } catch (e) {
    console.error("❌ Error printing the logs", e);
    if (res && !res.headersSent) return res.status(500).send({ error: e, message, success: false });
    return { error: e };
  }
};
