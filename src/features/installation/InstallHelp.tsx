import React, { useEffect, useRef, useState } from 'react';
import { closeOutside } from '../../shared/dialog.ts';

import {
  copy as GUIDE_COPY,
  detectEnvironment,
  guideFor as selectGuide,
  osNames as OS_NAMES,
  browserNames as BROWSER_NAMES,
  choices as CHOICES,
  actions as ACTIONS,
} from './pwa-guide.mjs';

const browserLabels: Partial<Record<string, string>> = BROWSER_NAMES;

type Language = keyof typeof GUIDE_COPY;
type OperatingSystem = keyof typeof CHOICES;
type Guide = keyof typeof ACTIONS.en;
type InstallModel = {
  environment: ReturnType<typeof detectEnvironment>;
  copy: typeof GUIDE_COPY;
  guideFor: typeof selectGuide;
  css: string;
};
type NativeInstallPrompt = Event & { prompt: () => unknown; userChoice: unknown };

function isOperatingSystem(value: string): value is OperatingSystem {
  return Object.prototype.hasOwnProperty.call(CHOICES, value);
}
function isGuide(value: string): value is Guide {
  return Object.prototype.hasOwnProperty.call(ACTIONS.en, value);
}
function isNativeInstallPrompt(event: Event): event is NativeInstallPrompt {
  return 'prompt' in event && typeof event.prompt === 'function' && 'userChoice' in event;
}
function SelectField({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: [string, string][];
}) {
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
}
function InstallIllustration({
  guide,
  os,
  language,
  copy,
  lines,
}: {
  guide: Guide;
  os: OperatingSystem;
  language: Language;
  copy: (typeof GUIDE_COPY)[Language];
  lines: string[];
}) {
  const icon =
    guide.startsWith('ios') || guide === 'mac'
      ? '↑'
      : guide === 'samsung'
        ? '☰'
        : guide === 'edge'
          ? '…'
          : guide === 'firefoxWindows'
            ? '⊕'
            : '⋮';
  return (
    <div
      className="pwa-visual"
      role="img"
      aria-label={copy.visual + ': ' + lines[1] + ' ' + (lines[2] || '')}
    >
      <div
        className={
          'pwa-visual-device' + (os === 'android' || os === 'ios' ? ' pwa-visual-phone' : '')
        }
      >
        <div className="pwa-visual-bar">
          <span className="pwa-visual-address" />
          <div className="pwa-visual-action">{icon}</div>
        </div>
        <div className="pwa-visual-arrow">↓</div>
        <div className="pwa-visual-menu">{ACTIONS[language][guide]}</div>
      </div>
    </div>
  );
}
export function InstallHelp({ model }: { model: InstallModel }) {
  const { environment, copy, guideFor, css } = model;
  const [language, setLanguage] = useState<Language>(environment.locale === 'lt' ? 'lt' : 'en');
  const initialOS = isOperatingSystem(environment.os) ? environment.os : 'unknown';
  const [os, setOS] = useState<OperatingSystem>(initialOS);
  const [browser, setBrowser] = useState(
    CHOICES[initialOS].includes(environment.browser) ? environment.browser : CHOICES[initialOS][0],
  );
  const [deferred, setDeferred] = useState<NativeInstallPrompt | null>(null);
  const [busy, setBusy] = useState(false);
  const [installed, setInstalled] = useState(
    () =>
      matchMedia('(display-mode: standalone)').matches ||
      ('standalone' in navigator && navigator.standalone === true),
  );
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    document.body.classList.toggle('pwa-installed', installed);
    function onPrompt(event: Event) {
      event.preventDefault();
      if (!installed && isNativeInstallPrompt(event)) setDeferred(event);
    }
    function onInstall() {
      setInstalled(true);
      setDeferred(null);
      dialog.current?.close();
    }
    function open(event: MouseEvent) {
      if (!(event.target instanceof Element) || !event.target.closest('.welcome-install')) return;
      event.preventDefault();
      if (!installed && dialog.current && !dialog.current.open) dialog.current.showModal();
    }
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstall);
    document.addEventListener('click', open);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstall);
      document.removeEventListener('click', open);
    };
  }, [installed]);
  const t = copy[language];
  const selectedGuide = guideFor(os, browser);
  const guide = isGuide(selectedGuide) ? selectedGuide : 'other';
  const lines = t.platforms[guide];
  async function promptInstall() {
    if (!deferred || busy || installed) return;
    const event = deferred;
    setDeferred(null);
    setBusy(true);
    try {
      await event.prompt();
      const choice = await event.userChoice;
      if (
        typeof choice === 'object' &&
        choice !== null &&
        'outcome' in choice &&
        choice.outcome === 'accepted'
      )
        dialog.current?.close();
    } catch {
      /* Keep manual instructions visible on failure. */
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <style>{css}</style>
      <dialog
        ref={dialog}
        className="pwa-help"
        aria-labelledby="pwa-help-title"
        lang={language}
        onClick={closeOutside}
      >
        <div className="pwa-help-head">
          <h2 id="pwa-help-title">{t.title}</h2>
          <button
            type="button"
            className="pwa-close"
            aria-label={t.close}
            onClick={() => dialog.current?.close()}
          >
            ×
          </button>
        </div>
        <div className="pwa-help-body">
          <p>{t.intro}</p>
          <button
            type="button"
            className="pwa-native"
            hidden={
              installed || !deferred || os !== environment.os || browser !== environment.browser
            }
            disabled={busy}
            onClick={promptInstall}
          >
            {t.install}
          </button>
          <div className="pwa-fields">
            <SelectField
              id="pwa-help-os"
              label={t.os}
              value={os}
              onChange={(next) => {
                if (!isOperatingSystem(next)) return;
                setOS(next);
                if (!CHOICES[next].includes(browser)) setBrowser(CHOICES[next][0]);
              }}
              options={Object.entries(OS_NAMES).map(([key, name]) => [key, name || t.otherOS])}
            />
            <SelectField
              id="pwa-help-browser"
              label={t.browser}
              value={browser}
              onChange={setBrowser}
              options={CHOICES[os].map((key) => [
                key,
                key === 'embedded'
                  ? language === 'lt'
                    ? 'Vidinė naršyklė'
                    : 'In-app browser'
                  : browserLabels[key] || t.otherBrowser,
              ])}
            />
            <SelectField
              id="pwa-help-language"
              label={t.language}
              value={language}
              onChange={(next) => {
                if (next === 'lt' || next === 'en') setLanguage(next);
              }}
              options={[
                ['en', 'English'],
                ['lt', 'Lietuvių'],
              ]}
            />
          </div>
          <InstallIllustration guide={guide} os={os} language={language} copy={t} lines={lines} />
          <ol>
            {lines.slice(1).map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ol>
          <p className="pwa-note">{t.fallback}</p>
        </div>
      </dialog>
    </>
  );
}
