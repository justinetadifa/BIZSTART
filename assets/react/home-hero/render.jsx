import React from 'react';
import { renderToString } from 'react-dom/server';
import { HomeHero } from './HomeHero.jsx';

export const html = renderToString(
  <HomeHero
    basePath="__LOCUS_BASE_PATH__"
    assetBase="__LOCUS_ASSET_BASE__"
    availability="__LOCUS_AVAILABILITY__"
    listingCount="__LOCUS_LISTING_COUNT__"
    birRows="__LOCUS_BIR_ROWS__"
  />
);
