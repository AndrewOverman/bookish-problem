/**
 * hCaptcha on sign-in, sign-up and password emails, so bots can't mass-create accounts or
 * send emails. The site key is public (it ends up in the app). Left blank in .env, the app
 * asks for no check, which only works while CAPTCHA protection is off in Supabase.
 */
export const CAPTCHA_SITE_KEY = process.env.EXPO_PUBLIC_HCAPTCHA_SITE_KEY?.trim() ?? '';

/** hCaptcha's script; the web Content-Security-Policy in netlify.toml allows its hosts. */
export const HCAPTCHA_SCRIPT = 'https://js.hcaptcha.com/1/api.js?render=explicit&recaptchacompat=off';

/**
 * The address the phone app's check says it runs on. hCaptcha only accepts hosts listed for
 * the site key, so this must be one of them (the web app uses its own address).
 */
export const CAPTCHA_HOST = 'https://bookish-problem.netlify.app';

export type CaptchaHandle = {
  /**
   * Runs the check (usually invisible; sometimes a picture puzzle) and returns a one-time
   * token for Supabase, or undefined when no site key is set. Throws if the person closes it.
   */
  getToken(): Promise<string | undefined>;
};

export const CAPTCHA_CLOSED = 'Finish the quick “are you human” check to carry on.';
