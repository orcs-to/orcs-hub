import open from "open";

/**
 * `open` opens a URL in the user's default browser. We delegate the
 * cross-platform spawn details to the package and only layer on a
 * disabled-state check so headless CI runs do not blow up.
 */
export const isBrowserDisabled = (env: NodeJS.ProcessEnv = process.env): boolean => {
  if (env["NO_BROWSER"]) {
    return true;
  }
  if (env["CI"]) {
    return true;
  }
  return false;
};

export type OpenInBrowserResult = "opened" | "skipped";

export const openInBrowser = async (
  url: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<OpenInBrowserResult> => {
  if (isBrowserDisabled(env)) {
    return "skipped";
  }
  await open(url);
  return "opened";
};
