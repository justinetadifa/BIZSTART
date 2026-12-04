import React from 'react';
import { hydrateRoot } from 'react-dom/client';
import { HomeHero } from './HomeHero.jsx';

const root = document.getElementById('locus-react-hero');
if (root && !root.dataset.hydrated) {
  hydrateRoot(
    root,
    <HomeHero
      basePath={root.dataset.basePath || ''}
      assetBase={root.dataset.assetBase}
      availability={root.dataset.availability}
      listingCount={root.dataset.listingCount || '0'}
      birRows={root.dataset.birRows || '1,542'}
    />,
    {
      onRecoverableError(error) { console.error('LOCUS-SF hero hydration:', error); },
    }
  );
  root.dataset.hydrated = 'true';
}
