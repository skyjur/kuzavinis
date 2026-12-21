import React from 'react';
import { Button } from '../../shared/Button.tsx';
import { closeOutside } from '../../shared/dialog.ts';

export function About({ license }: { license: string }) {
  return (
    <dialog id="aboutDialog" aria-labelledby="aboutTitle" onClick={closeOutside}>
      <div className="dialog-head">
        <h2 id="aboutTitle">Autorių teisės ir licencijos</h2>
        <Button
          variant="icon"
          id="aboutClose"
          aria-label="Uždaryti"
          onClick={(event) => event.currentTarget.closest('dialog')?.close()}
        >
          ×
        </Button>
      </div>
      <div className="dialog-body">
        <p>
          <strong>Žodynas</strong>
          <br />
          Kazimieras Kuzavinis,
          <i>Lotynų–lietuvių kalbų žodynas</i>, 2-asis leidimas, 2007. Skaitmeninis leidimas ©
          Vilniaus universitetas, 2009–2011.
          <a
            href="https://www.flf.vu.lt/institutai/arksi/struktura/kfk/lotynu-lietuviu-kalbu-zodynas"
            target="_blank"
            rel="noopener noreferrer"
          >
            Originalus žodynas
          </a>
          .
        </p>
        <p>
          <strong>Programėlės kodas</strong>
          <br />© 2026 Kuzavinis contributors · MIT licencija. Licencija taikoma originaliam
          programėlės kodui ir dokumentacijai tiek, kiek projekto dalyviai turi atitinkamas teises.
          <a href="https://github.com/skyjur/kuzavinis" target="_blank" rel="noopener noreferrer">
            Atvirasis kodas
          </a>
          .
        </p>
        <details>
          <summary>Visas MIT licencijos tekstas (anglų k.)</summary>
          <pre className="license-text">{license}</pre>
        </details>
        <p>
          <strong>Morfologiniai duomenys</strong>
          <br />
          UniMorph Latin (English Wiktionary) ir išvestiniai UniMorph duomenys –
          <a
            href="https://creativecommons.org/licenses/by-sa/3.0/"
            target="_blank"
            rel="noopener noreferrer"
          >
            CC BY-SA 3.0
          </a>
          .
          <a href="https://github.com/unimorph/lat" target="_blank" rel="noopener noreferrer">
            Šaltinis
          </a>
          .
        </p>
        <p>
          <strong>VU logotipas</strong>
          <br />
          VU Filologijos fakulteto logotipas –
          <a
            href="https://www.flf.vu.lt/apie-fakulteta/stiliaus-knyga"
            target="_blank"
            rel="noopener noreferrer"
          >
            VU FLF stiliaus knyga
          </a>
          . MIT licencija netaikoma žodyno turiniui, UniMorph duomenims, VU logotipui ar kitų šalių
          kūriniams.
        </p>
      </div>
    </dialog>
  );
}
