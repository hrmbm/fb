/**
 * Browser Adapter Architecture
 * Supports CloakBrowserManager, Isolated Chromium/Docker Containers, and Manual Fallback
 * without locking the application to a single browser or storing sensitive credentials.
 */

export type AdapterKind = 'cloak' | 'generic' | 'manual';

export interface BrowserProfileConfig {
  id: string;
  name: string;
  adapter_type: AdapterKind;
  external_profile_id?: string | null;
  user_data_dir?: string | null;
  proxy_type: 'direct' | 'http' | 'https' | 'socks5';
  proxy_host?: string | null;
  proxy_port?: number | null;
  proxy_username?: string | null;
}

export interface ActiveContainerSession {
  name: string;
  pid: number;
  startedAt: string;
  targetUrl?: string;
}

export interface CompanionHealth {
  online: boolean;
  cloakAvailable: boolean;
  genericBrowserAvailable: boolean;
  genericBrowserBinary?: string | null;
  agentVersion?: string;
  cloakManagerUrl?: string;
  novncUrl?: string | null;
  profileBaseDir?: string | null;
  activeGenericProfiles?: ActiveContainerSession[];
  error?: string;
}

export interface LaunchResult {
  success: boolean;
  adapterUsed: AdapterKind;
  mode: 'companion_launch' | 'manual_fallback';
  message: string;
  cliCommand?: string;
  targetUrl: string;
  novncUrl?: string | null;
  pid?: number;
}

export interface BrowserAdapter {
  readonly kind: AdapterKind;
  launchProfile(profile: BrowserProfileConfig, targetUrl: string, companionUrl: string, token?: string): Promise<LaunchResult>;
  stopProfile(profile: BrowserProfileConfig, companionUrl: string, token?: string): Promise<{ success: boolean; message: string }>;
}

function buildCompanionHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const resolvedToken = token || (typeof localStorage !== 'undefined' ? localStorage.getItem('omni_companion_token') || '' : '');
  if (resolvedToken) {
    headers['X-Companion-Token'] = resolvedToken;
  }
  return headers;
}

export async function checkCompanionHealth(companionUrl: string, token?: string): Promise<CompanionHealth> {
  if (!companionUrl) {
    return { online: false, cloakAvailable: false, genericBrowserAvailable: false, error: 'Companion URL not set' };
  }
  try {
    const resp = await fetch(`${companionUrl.replace(/\/$/, '')}/health`, {
      method: 'GET',
      headers: buildCompanionHeaders(token),
      signal: AbortSignal.timeout(2500),
    });
    if (!resp.ok) {
      return { online: false, cloakAvailable: false, genericBrowserAvailable: false, error: `HTTP ${resp.status}` };
    }
    const data = await resp.json();
    return {
      online: data.status === 'online',
      cloakAvailable: Boolean(data.cloakAvailable),
      genericBrowserAvailable: Boolean(data.genericBrowserAvailable),
      genericBrowserBinary: data.genericBrowserBinary || null,
      agentVersion: data.agentVersion,
      cloakManagerUrl: data.cloakManagerUrl,
      novncUrl: data.novncUrl || null,
      profileBaseDir: data.profileBaseDir || null,
      activeGenericProfiles: Array.isArray(data.activeGenericProfiles) ? data.activeGenericProfiles : [],
    };
  } catch (err) {
    return {
      online: false,
      cloakAvailable: false,
      genericBrowserAvailable: false,
      error: err instanceof Error ? err.message : 'Local companion unreachable',
    };
  }
}

export async function fetchCloakProfilesFromCompanion(
  companionUrl: string,
  token?: string
): Promise<Array<{ id: string; name: string; status?: string }>> {
  const resp = await fetch(`${companionUrl.replace(/\/$/, '')}/cloak/profiles`, {
    method: 'GET',
    headers: buildCompanionHeaders(token),
    signal: AbortSignal.timeout(3000),
  });
  if (!resp.ok) throw new Error(`CloakBrowser-Manager returned ${resp.status}`);
  const data = await resp.json();
  return Array.isArray(data) ? data : data.profiles || [];
}

class CloakBrowserAdapter implements BrowserAdapter {
  readonly kind = 'cloak' as const;

  async launchProfile(
    profile: BrowserProfileConfig,
    targetUrl: string,
    companionUrl: string,
    token?: string
  ): Promise<LaunchResult> {
    const proxyHint =
      profile.proxy_type !== 'direct' && profile.proxy_host
        ? ` --proxy-server=${profile.proxy_type}://${profile.proxy_host}:${profile.proxy_port || 8080}`
        : '';
    const cliCommand = profile.external_profile_id
      ? `curl -X POST http://127.0.0.1:4000/api/profiles/${profile.external_profile_id}/launch`
      : `google-chrome --user-data-dir="~/.omni-browser-profiles/${profile.name}"${proxyHint} "${targetUrl}"`;

    try {
      const resp = await fetch(`${companionUrl.replace(/\/$/, '')}/profiles/launch`, {
        method: 'POST',
        headers: buildCompanionHeaders(token),
        body: JSON.stringify({
          adapterType: 'cloak',
          externalProfileId: profile.external_profile_id,
          profileName: profile.name,
          targetUrl,
          proxyUrl:
            profile.proxy_type !== 'direct' && profile.proxy_host
              ? `${profile.proxy_type}://${profile.proxy_host}:${profile.proxy_port || 8080}`
              : undefined,
        }),
        signal: AbortSignal.timeout(4500),
      });
      const data = await resp.json();
      if (resp.ok && data.launched) {
        return {
          success: true,
          adapterUsed: data.adapter || 'cloak',
          mode: 'companion_launch',
          message: `Isolated browser container "${profile.name}" is active${data.pid ? ` (PID ${data.pid})` : ''}.`,
          cliCommand,
          targetUrl,
          novncUrl: data.novncUrl || null,
          pid: data.pid,
        };
      }
      return {
        success: false,
        adapterUsed: 'cloak',
        mode: 'manual_fallback',
        message: data.error || 'CloakBrowser-Manager did not launch profile. Use Docker container or manual launch.',
        cliCommand,
        targetUrl,
      };
    } catch {
      return {
        success: false,
        adapterUsed: 'cloak',
        mode: 'manual_fallback',
        message: 'Companion offline. Start Local Companion or Docker Container on your machine, then launch again.',
        cliCommand,
        targetUrl,
      };
    }
  }

  async stopProfile(profile: BrowserProfileConfig, companionUrl: string, token?: string) {
    try {
      const resp = await fetch(`${companionUrl.replace(/\/$/, '')}/profiles/stop`, {
        method: 'POST',
        headers: buildCompanionHeaders(token),
        body: JSON.stringify({
          adapterType: 'cloak',
          externalProfileId: profile.external_profile_id,
          profileName: profile.name,
        }),
        signal: AbortSignal.timeout(3000),
      });
      const data = await resp.json();
      return { success: Boolean(data.stopped), message: data.message || 'Stop signal sent.' };
    } catch {
      return { success: false, message: 'Companion offline; close browser window manually.' };
    }
  }
}

class GenericBrowserAdapter implements BrowserAdapter {
  readonly kind = 'generic' as const;

  async launchProfile(
    profile: BrowserProfileConfig,
    targetUrl: string,
    companionUrl: string,
    token?: string
  ): Promise<LaunchResult> {
    const dir = profile.user_data_dir || `~/.omni-browser-profiles/${profile.name.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    const proxyFlag =
      profile.proxy_type !== 'direct' && profile.proxy_host
        ? ` --proxy-server="${profile.proxy_type}://${profile.proxy_host}:${profile.proxy_port || 8080}"`
        : '';
    const cliCommand = `chromium --user-data-dir="${dir}"${proxyFlag} "${targetUrl}"`;

    try {
      const resp = await fetch(`${companionUrl.replace(/\/$/, '')}/profiles/launch`, {
        method: 'POST',
        headers: buildCompanionHeaders(token),
        body: JSON.stringify({
          adapterType: 'generic',
          profileName: profile.name,
          targetUrl,
          proxyUrl:
            profile.proxy_type !== 'direct' && profile.proxy_host
              ? `${profile.proxy_type}://${profile.proxy_host}:${profile.proxy_port || 8080}`
              : undefined,
        }),
        signal: AbortSignal.timeout(4500),
      });
      const data = await resp.json();
      if (resp.ok && data.launched) {
        return {
          success: true,
          adapterUsed: 'generic',
          mode: 'companion_launch',
          message: `Isolated browser container "${profile.name}" launched (PID ${data.pid}).`,
          cliCommand,
          targetUrl,
          novncUrl: data.novncUrl || null,
          pid: data.pid,
        };
      }
      return {
        success: false,
        adapterUsed: 'generic',
        mode: 'manual_fallback',
        message: data.error || 'Unable to launch local browser automatically.',
        cliCommand,
        targetUrl,
      };
    } catch {
      return {
        success: false,
        adapterUsed: 'generic',
        mode: 'manual_fallback',
        message: 'Companion offline. Run the Docker container or Local Companion script on your machine.',
        cliCommand,
        targetUrl,
      };
    }
  }

  async stopProfile(profile: BrowserProfileConfig, companionUrl: string, token?: string) {
    try {
      const resp = await fetch(`${companionUrl.replace(/\/$/, '')}/profiles/stop`, {
        method: 'POST',
        headers: buildCompanionHeaders(token),
        body: JSON.stringify({
          adapterType: 'generic',
          profileName: profile.name,
        }),
        signal: AbortSignal.timeout(3000),
      });
      const data = await resp.json();
      return {
        success: Boolean(data.stopped),
        message: data.stopped ? `Container "${profile.name}" stopped cleanly.` : data.message || 'Not running.',
      };
    } catch {
      return { success: false, message: 'Companion offline; close browser window manually.' };
    }
  }
}

class ManualBrowserAdapter implements BrowserAdapter {
  readonly kind = 'manual' as const;

  async launchProfile(profile: BrowserProfileConfig, targetUrl: string): Promise<LaunchResult> {
    return {
      success: true,
      adapterUsed: 'manual',
      mode: 'manual_fallback',
      message: `Manual workflow ready: switch to browser profile "${profile.name}" and open ${targetUrl}.`,
      cliCommand: `Open profile "${profile.name}" -> ${targetUrl}`,
      targetUrl,
    };
  }

  async stopProfile() {
    return { success: true, message: 'Manual session marked inactive.' };
  }
}

export function getBrowserAdapter(kind: AdapterKind): BrowserAdapter {
  if (kind === 'cloak') return new CloakBrowserAdapter();
  if (kind === 'generic') return new GenericBrowserAdapter();
  return new ManualBrowserAdapter();
}
