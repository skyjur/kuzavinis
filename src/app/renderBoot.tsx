import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppShell } from './AppShell.tsx';

process.stdout.write(
  renderToStaticMarkup(
    <AppShell
      model={{
        version: '__APP_VERSION__',
        license: '__MIT_LICENSE__',
        boot: true,
        stage: 'checking',
        home: true,
        small: true,
        recent: [],
        count: '',
        results: null,
        article: null,
      }}
    />,
  ),
);
