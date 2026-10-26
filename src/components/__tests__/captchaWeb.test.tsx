import { render } from '@testing-library/react-native';
import { createRef } from 'react';

import type { CaptchaHandle } from '../../lib/captcha';

jest.mock('../../lib/captcha', () => ({ ...jest.requireActual('../../lib/captcha'), CAPTCHA_SITE_KEY: 'site-key' }));

const hcaptcha = {
  render: jest.fn(() => 'widget-1'),
  reset: jest.fn(),
  execute: jest.fn(),
};

beforeEach(() => {
  jest.clearAllMocks();
  (globalThis as unknown as { window: unknown }).window = Object.assign(globalThis.window ?? {}, { hcaptcha });
});

// The web version, imported by name since tests run as a phone.
const { Captcha } = require('../Captcha.web') as typeof import('../Captcha.web');

describe('web hCaptcha', () => {
  it('runs an invisible check with the site key and returns its token', async () => {
    hcaptcha.execute.mockResolvedValue({ response: 'token-1' });
    const ref = createRef<CaptchaHandle>();
    await render(<Captcha ref={ref} />);
    await expect(ref.current!.getToken()).resolves.toBe('token-1');
    expect(hcaptcha.render).toHaveBeenCalledWith(expect.anything(), { sitekey: 'site-key', size: 'invisible' });
  });

  it('starts fresh for every check, since tokens work once', async () => {
    hcaptcha.execute.mockResolvedValueOnce({ response: 'a' }).mockResolvedValueOnce({ response: 'b' });
    const ref = createRef<CaptchaHandle>();
    await render(<Captcha ref={ref} />);
    await ref.current!.getToken();
    await expect(ref.current!.getToken()).resolves.toBe('b');
    expect(hcaptcha.render).toHaveBeenCalledTimes(1);
    expect(hcaptcha.reset).toHaveBeenCalledWith('widget-1');
  });

  it('says to finish the check when it is closed', async () => {
    hcaptcha.execute.mockRejectedValue('challenge-closed');
    const ref = createRef<CaptchaHandle>();
    await render(<Captcha ref={ref} />);
    await expect(ref.current!.getToken()).rejects.toThrow('are you human');
  });
});
