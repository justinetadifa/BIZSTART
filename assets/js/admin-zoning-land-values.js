(() => {
  'use strict';
  const element = document.querySelector('[data-land-source-map]');
  const leaflet = window.L;
  if (!element || !leaflet) return;

  const config = window.SFC_APP_CONFIG;
  const data = JSON.parse(document.getElementById('land-source-map-data').textContent);
  const map = leaflet.map(element, { scrollWheelZoom: false });
  leaflet.tileLayer(config.mapTileUrl, { attribution: config.mapAttribution }).addTo(map);
  const districts = leaflet.geoJSON(data, {
    style: (feature) => feature.properties.isOverlay
      ? { color: '#7c3f82', fillColor: '#7c3f82', fillOpacity: 0.12, dashArray: '5 4', weight: 2 }
      : { color: '#334155', fillColor: '#64748b', fillOpacity: 0.22, weight: 2 },
    onEachFeature: (feature, layer) => {
      const { districtCode, districtName, isOverlay } = feature.properties;
      const label = document.createElement('span');
      label.textContent = [districtCode, districtName, isOverlay ? 'Overlay' : ''].filter(Boolean).join(' · ');
      layer.bindPopup(label);
    }
  }).addTo(map);
  map.fitBounds(districts.getBounds(), { padding: [24, 24], maxZoom: 17 });
})();
