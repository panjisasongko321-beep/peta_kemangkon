/* ==========================================================================
   Portal WebGIS & Profil Wilayah Kecamatan Kemangkon
   UI enhancements, HOTOSM/Clip integration, sidebar, controls & zoom-to-desa
   ========================================================================== */
(function () {
    'use strict';

    if (typeof map === 'undefined' || typeof L === 'undefined') {
        return;
    }

    var INITIAL_BOUNDS = [
        [-7.46277343637759, 109.3285989083266],
        [-7.43396057963804, 109.38278924273291]
    ];

    /* ----------------------------------------------------------------------
       Helpers
       ---------------------------------------------------------------------- */
    function escapeHtml(str) {
        return String(str === null || str === undefined ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatNumber(n) {
        return Number(n || 0).toLocaleString('id-ID');
    }

    function computeFeatureCount(geojson) {
        return geojson && Array.isArray(geojson.features) ? geojson.features.length : 0;
    }

    /* Spherical polygon area in hectares from GeoJSON lon/lat rings */
    function ringAreaSqM(ring) {
        if (!Array.isArray(ring) || ring.length < 3) {
            return 0;
        }
        var R = 6378137;
        var area = 0;
        for (var i = 0; i < ring.length - 1; i++) {
            var p1 = ring[i];
            var p2 = ring[i + 1];
            area += (p2[0] - p1[0]) * Math.PI / 180 *
                (2 + Math.sin(p1[1] * Math.PI / 180) + Math.sin(p2[1] * Math.PI / 180));
        }
        return Math.abs(area * R * R / 2);
    }

    function computeGeoJsonAreaHa(geojson) {
        if (!geojson || !Array.isArray(geojson.features)) {
            return 0;
        }
        var totalSqM = 0;
        geojson.features.forEach(function (feat) {
            var geom = feat && feat.geometry;
            if (!geom || !geom.coordinates) {
                return;
            }
            if (geom.type === 'Polygon') {
                geom.coordinates.forEach(function (ring, idx) {
                    var a = ringAreaSqM(ring);
                    totalSqM += idx === 0 ? a : -a;
                });
            } else if (geom.type === 'MultiPolygon') {
                geom.coordinates.forEach(function (poly) {
                    poly.forEach(function (ring, idx) {
                        var a = ringAreaSqM(ring);
                        totalSqM += idx === 0 ? a : -a;
                    });
                });
            }
        });
        return totalSqM / 10000;
    }

    function formatArea(ha) {
        if (!ha || ha <= 0) {
            return '-';
        }
        if (ha >= 100) {
            return (ha / 100).toFixed(2).replace('.', ',') + ' km²';
        }
        return ha.toFixed(1).replace('.', ',') + ' ha';
    }

    function buildPopupCard(kicker, title, rows) {
        var html = '<div class="popup-card">' +
            '<div class="popup-card-head">' +
            '<span class="popup-card-kicker">' + escapeHtml(kicker) + '</span>' +
            '<h4 class="popup-card-title">' + escapeHtml(title) + '</h4>' +
            '</div><div class="popup-card-body">';
        var validRows = rows.filter(function (r) {
            return r && r.v !== null && r.v !== undefined && String(r.v).trim() !== '';
        });
        if (validRows.length === 0) {
            html += '<div class="popup-kv"><span class="popup-k">Status</span><span class="popup-v">Tanpa atribut tambahan</span></div>';
        } else {
            validRows.forEach(function (r) {
                html += '<div class="popup-kv">' +
                    '<span class="popup-k">' + escapeHtml(r.k) + '</span>' +
                    '<span class="popup-v">' + escapeHtml(r.v) + '</span>' +
                    '</div>';
            });
        }
        html += '</div></div>';
        return html;
    }

    function showToast(message) {
        var el = document.getElementById('portal-toast');
        if (!el) {
            el = document.createElement('div');
            el.id = 'portal-toast';
            el.className = 'portal-toast';
            el.setAttribute('role', 'status');
            el.setAttribute('aria-live', 'polite');
            document.body.appendChild(el);
        }
        el.textContent = message;
        el.classList.add('is-visible');
        clearTimeout(el._timer);
        el._timer = setTimeout(function () {
            el.classList.remove('is-visible');
        }, 2600);
    }

    /* ----------------------------------------------------------------------
       1. Basemaps (Google Maps default + Satellite + OpenStreetMap)
       ---------------------------------------------------------------------- */
    var basemapDefs = [];
    if (typeof layer_GoogleMaps_0 !== 'undefined') {
        basemapDefs.push({
            id: 'gmaps',
            label: 'Jalan',
            fullLabel: 'Google Maps',
            icon: 'fa-road',
            layer: layer_GoogleMaps_0
        });
    }

    var layerGoogleSat = L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
        pane: 'pane_GoogleMaps_0',
        opacity: 1.0,
        attribution: 'Google Satellite',
        minZoom: 1,
        maxZoom: 22
    });
    basemapDefs.push({
        id: 'gsat',
        label: 'Satelit',
        fullLabel: 'Google Satelit',
        icon: 'fa-globe',
        layer: layerGoogleSat
    });

    var layerOsm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        pane: 'pane_GoogleMaps_0',
        opacity: 1.0,
        attribution: '&copy; OpenStreetMap contributors',
        minZoom: 1,
        maxZoom: 19
    });
    basemapDefs.push({
        id: 'osm',
        label: 'OSM',
        fullLabel: 'OpenStreetMap',
        icon: 'fa-map',
        layer: layerOsm
    });

    var activeBasemapId = 'gmaps';
    function setBasemap(id) {
        var target = basemapDefs.filter(function (b) { return b.id === id; })[0];
        if (!target) {
            return;
        }
        basemapDefs.forEach(function (b) {
            if (b.id !== id && map.hasLayer(b.layer)) {
                map.removeLayer(b.layer);
            }
        });
        if (!map.hasLayer(target.layer)) {
            map.addLayer(target.layer);
        }
        activeBasemapId = id;
        var btns = document.querySelectorAll('.basemap-btn');
        Array.prototype.forEach.call(btns, function (btn) {
            btn.classList.toggle('is-active', btn.getAttribute('data-basemap') === id);
        });
    }

    /* ----------------------------------------------------------------------
       2. Improve Existing Village Polygon Transparency (so basemap shines!)
       ---------------------------------------------------------------------- */
    var focusDesaDefs = [
        {
            id: 'karangtengah',
            name: 'Karangtengah',
            layer: typeof layer_data_petaDesaKarangtengahadministrasidesa_ar_25k_22 !== 'undefined' ? layer_data_petaDesaKarangtengahadministrasidesa_ar_25k_22 : null,
            data: typeof json_data_petaDesaKarangtengahadministrasidesa_ar_25k_22 !== 'undefined' ? json_data_petaDesaKarangtengahadministrasidesa_ar_25k_22 : null,
            stroke: '#0d9488',
            fill: '#14b8a6',
            weight: 3.5,
            legendIcon: 'legend/data_petaDesaKarangtengahadministrasidesa_ar_25k_22.png',
            detailNote: 'Fokus utama • RW 01–10, POI lokal & OSM'
        },
        {
            id: 'sumilir',
            name: 'Sumilir',
            layer: typeof layer_data_petadesa_Sumiliradministrasidesa_ar_25k_20 !== 'undefined' ? layer_data_petadesa_Sumiliradministrasidesa_ar_25k_20 : null,
            data: typeof json_data_petadesa_Sumiliradministrasidesa_ar_25k_20 !== 'undefined' ? json_data_petadesa_Sumiliradministrasidesa_ar_25k_20 : null,
            stroke: '#ea580c',
            fill: '#fb923c',
            weight: 2.8,
            legendIcon: 'legend/data_petadesa_Sumiliradministrasidesa_ar_25k_20.png',
            detailNote: 'Batas administrasi 25K'
        },
        {
            id: 'kalialang',
            name: 'Kalialang',
            layer: typeof layer_data_petadesa_kalialangadministrasidesa_ar_25k_8 !== 'undefined' ? layer_data_petadesa_kalialangadministrasidesa_ar_25k_8 : null,
            data: typeof json_data_petadesa_kalialangadministrasidesa_ar_25k_8 !== 'undefined' ? json_data_petadesa_kalialangadministrasidesa_ar_25k_8 : null,
            stroke: '#2563eb',
            fill: '#60a5fa',
            weight: 2.8,
            legendIcon: 'legend/data_petadesa_kalialangadministrasidesa_ar_25k_8.png',
            detailNote: 'Batas administrasi 25K'
        },
        {
            id: 'gambarsari',
            name: 'Gambarsari',
            layer: typeof layer_data_petadesa_gambarsariadministrasidesa_ar_25k_6 !== 'undefined' ? layer_data_petadesa_gambarsariadministrasidesa_ar_25k_6 : null,
            data: typeof json_data_petadesa_gambarsariadministrasidesa_ar_25k_6 !== 'undefined' ? json_data_petadesa_gambarsariadministrasidesa_ar_25k_6 : null,
            stroke: '#7c3aed',
            fill: '#a78bfa',
            weight: 2.8,
            legendIcon: 'legend/data_petadesa_gambarsariadministrasidesa_ar_25k_6.png',
            detailNote: 'Batas administrasi 25K'
        },
        {
            id: 'muntang',
            name: 'Muntang',
            layer: typeof layer_data_petadesa_muntangadministrasidesa_ar_25k_15 !== 'undefined' ? layer_data_petadesa_muntangadministrasidesa_ar_25k_15 : null,
            data: typeof json_data_petadesa_muntangadministrasidesa_ar_25k_15 !== 'undefined' ? json_data_petadesa_muntangadministrasidesa_ar_25k_15 : null,
            stroke: '#16a34a',
            fill: '#4ade80',
            weight: 2.8,
            legendIcon: 'legend/data_petadesa_muntangadministrasidesa_ar_25k_15.png',
            detailNote: 'Batas 25K • Bangunan & jaringan OSM'
        }
    ];

    var otherDesaDefs = [
        { name: 'Bakulan', layer: typeof layer_data_petadesa_bakulanadministrasidesa_ar_25k_4 !== 'undefined' ? layer_data_petadesa_bakulanadministrasidesa_ar_25k_4 : null, color: '#dc2626' },
        { name: 'Bokol', layer: typeof layer_data_petadesa_bokol2administrasidesa_ar_25k_5 !== 'undefined' ? layer_data_petadesa_bokol2administrasidesa_ar_25k_5 : null, color: '#db2777' },
        { name: 'Jetis', layer: typeof layer_data_petadesa_jetisadministrasidesa_ar_25k_7 !== 'undefined' ? layer_data_petadesa_jetisadministrasidesa_ar_25k_7 : null, color: '#92400e' },
        { name: 'Karangkemiri', layer: typeof layer_data_petadesa_karangkemiriadministrasidesa_ar_25k_9 !== 'undefined' ? layer_data_petadesa_karangkemiriadministrasidesa_ar_25k_9 : null, color: '#ca8a04' },
        { name: 'Kedungbenda', layer: typeof layer_data_petadesa_kedungbendaadministrasidesa_ar_25k_10 !== 'undefined' ? layer_data_petadesa_kedungbendaadministrasidesa_ar_25k_10 : null, color: '#7c2d12' },
        { name: 'Kedunglegok', layer: typeof layer_data_petadesa_kedunglegokadministrasidesa_ar_25k_11 !== 'undefined' ? layer_data_petadesa_kedunglegokadministrasidesa_ar_25k_11 : null, color: '#e11d48' },
        { name: 'Kemangkon', layer: typeof layer_data_petadesa_kemangkonadministrasidesa_ar_25k_12 !== 'undefined' ? layer_data_petadesa_kemangkonadministrasidesa_ar_25k_12 : null, color: '#be123c' },
        { name: 'Majasem', layer: typeof layer_data_petadesa_majasemadministrasidesa_ar_25k_13 !== 'undefined' ? layer_data_petadesa_majasemadministrasidesa_ar_25k_13 : null, color: '#b91c1c' },
        { name: 'Majatengah', layer: typeof layer_data_petadesa_majatengahadministrasidesa_ar_25k_14 !== 'undefined' ? layer_data_petadesa_majatengahadministrasidesa_ar_25k_14 : null, color: '#ec4899' },
        { name: 'Panican', layer: typeof layer_data_petadesa_panicanadministrasidesa_ar_25k_16 !== 'undefined' ? layer_data_petadesa_panicanadministrasidesa_ar_25k_16 : null, color: '#7e22ce' },
        { name: 'Pegandekan', layer: typeof layer_data_petadesa_pegandekanadministrasidesa_ar_25k_17 !== 'undefined' ? layer_data_petadesa_pegandekanadministrasidesa_ar_25k_17 : null, color: '#15803d' },
        { name: 'Pelumutan', layer: typeof layer_data_petadesa_pelumutanadministrasidesa_ar_25k_18 !== 'undefined' ? layer_data_petadesa_pelumutanadministrasidesa_ar_25k_18 : null, color: '#991b1b' },
        { name: 'Senon', layer: typeof layer_data_petadesa_senonadministrasidesa_ar_25k_19 !== 'undefined' ? layer_data_petadesa_senonadministrasidesa_ar_25k_19 : null, color: '#f43f5e' },
        { name: 'Toyareka', layer: typeof layer_data_petadesa_toyarekaadministrasidesa_ar_25k_21 !== 'undefined' ? layer_data_petadesa_toyarekaadministrasidesa_ar_25k_21 : null, color: '#4d7c0f' }
    ].filter(function (d) { return !!d.layer; });

    /* Group the 14 non-focus villages so user can toggle them cleanly together */
    var otherDesaGroup = L.layerGroup();
    otherDesaDefs.forEach(function (d) {
        if (map.hasLayer(d.layer)) {
            map.removeLayer(d.layer);
        }
        otherDesaGroup.addLayer(d.layer);
    });
    /* Default OFF? Actually keep softly tinted & ON so full kecamatan feels complete! */
    otherDesaGroup.addTo(map);

    /* Hide opaque duplicate batas_kec_2 so Google Maps is completely visible */
    if (typeof layer_data_petabatas_kec_2 !== 'undefined') {
        if (map.hasLayer(layer_data_petabatas_kec_2)) {
            map.removeLayer(layer_data_petabatas_kec_2);
        }
    }

    var areaOpacityFactor = 0.22;
    function applyAreaStyles() {
        focusDesaDefs.forEach(function (d) {
            if (!d.layer || typeof d.layer.setStyle !== 'function') {
                return;
            }
            d.layer.setStyle({
                color: d.stroke,
                weight: d.weight,
                opacity: 0.95,
                fill: true,
                fillColor: d.fill,
                fillOpacity: d.id === 'karangtengah' ? Math.max(0.06, areaOpacityFactor * 0.55) : areaOpacityFactor
            });
        });

        otherDesaDefs.forEach(function (d) {
            if (!d.layer || typeof d.layer.setStyle !== 'function') {
                return;
            }
            d.layer.setStyle({
                color: d.color,
                weight: 1.2,
                opacity: 0.55,
                dashArray: '4 3',
                fill: true,
                fillColor: d.color,
                fillOpacity: Math.max(0.03, areaOpacityFactor * 0.35)
            });
        });

        if (typeof layer_data_petaPolygon_23 !== 'undefined' && typeof layer_data_petaPolygon_23.setStyle === 'function') {
            layer_data_petaPolygon_23.eachLayer(function (sub) {
                if (typeof sub.setStyle === 'function') {
                    sub.setStyle({
                        fillOpacity: Math.min(0.68, Math.max(0.18, areaOpacityFactor * 2.1)),
                        opacity: 0.85,
                        weight: 1.4
                    });
                }
            });
        }
    }
    applyAreaStyles();

    /* ----------------------------------------------------------------------
       3. Instantiate New HOTOSM / Clip Layers (Karangtengah & Muntang)
       ---------------------------------------------------------------------- */
    var osmLayers = {
        ktBuildings: null,
        ktPoints: null,
        mtBuildings: null,
        mtLines: null,
        mtPoints: null
    };

    function osmPopupForBuilding(feature, desaName) {
        var p = feature.properties || {};
        return buildPopupCard('Bangunan HOTOSM • ' + desaName, p.name || 'Bangunan', [
            { k: 'Desa', v: desaName },
            { k: 'Tipe', v: p.building && p.building !== 'yes' ? p.building : 'Bangunan' },
            { k: 'Alamat', v: p.addr_stree || '' },
            { k: 'Material Atap', v: p.roof_mater || '' },
            { k: 'OSM ID', v: p.osm_id || '' },
            { k: 'Sumber', v: 'HOTOSM Clip' }
        ]);
    }

    function osmPopupForPoint(feature, desaName) {
        var p = feature.properties || {};
        var jenis = p.amenity || p.office || p.shop || p.tourism || p.emergency || 'Fasilitas';
        var labelMap = {
            school: 'Sekolah',
            place_of_worship: 'Tempat Ibadah',
            government: 'Pemerintahan',
            library: 'Perpustakaan / Taman Baca'
        };
        return buildPopupCard('Fasilitas HOTOSM • ' + desaName, p.name || 'Titik Fasilitas', [
            { k: 'Desa', v: desaName },
            { k: 'Kategori', v: labelMap[jenis] || jenis },
            { k: 'Alamat', v: p.addr_stree || '' },
            { k: 'Pengelola', v: p.operator || '' },
            { k: 'Jam Buka', v: p.opening_ho || '' },
            { k: 'Sumber', v: 'HOTOSM Clip' }
        ]);
    }

    function osmPopupForLine(feature, desaName) {
        var p = feature.properties || {};
        var kind = p.waterway ? ('Sungai (' + p.waterway + ')') :
            (p.highway ? ('Jalan (' + p.highway + ')') : 'Jalur Lainnya');
        return buildPopupCard('Jaringan HOTOSM • ' + desaName, p.name || kind, [
            { k: 'Desa', v: desaName },
            { k: 'Jenis', v: kind },
            { k: 'Permukaan', v: p.surface || '' },
            { k: 'OSM ID', v: p.osm_id || '' },
            { k: 'Sumber', v: 'HOTOSM Clip' }
        ]);
    }

    /* Dedicated panes so layering order stays super clean */
    map.createPane('pane_osm_buildings');
    map.getPane('pane_osm_buildings').style.zIndex = 423;
    map.createPane('pane_osm_lines');
    map.getPane('pane_osm_lines').style.zIndex = 425;
    map.createPane('pane_osm_points');
    map.getPane('pane_osm_points').style.zIndex = 428;

    if (typeof json_areaKarangtengah_poly_10 !== 'undefined' && computeFeatureCount(json_areaKarangtengah_poly_10) > 0) {
        osmLayers.ktBuildings = L.geoJson(json_areaKarangtengah_poly_10, {
            pane: 'pane_osm_buildings',
            interactive: true,
            style: function () {
                return {
                    color: '#0f766e',
                    weight: 0.7,
                    opacity: 0.75,
                    fillColor: '#14b8a6',
                    fillOpacity: 0.42
                };
            },
            onEachFeature: function (feature, layer) {
                layer.bindPopup(osmPopupForBuilding(feature, 'Karangtengah'), { maxHeight: 320 });
            }
        });
    }

    if (typeof json_areaMuntang_poly_13 !== 'undefined' && computeFeatureCount(json_areaMuntang_poly_13) > 0) {
        osmLayers.mtBuildings = L.geoJson(json_areaMuntang_poly_13, {
            pane: 'pane_osm_buildings',
            interactive: true,
            style: function () {
                return {
                    color: '#15803d',
                    weight: 0.7,
                    opacity: 0.75,
                    fillColor: '#4ade80',
                    fillOpacity: 0.42
                };
            },
            onEachFeature: function (feature, layer) {
                layer.bindPopup(osmPopupForBuilding(feature, 'Muntang'), { maxHeight: 320 });
            }
        });
    }

    if (typeof json_areaMuntang_line_11 !== 'undefined' && computeFeatureCount(json_areaMuntang_line_11) > 0) {
        osmLayers.mtLines = L.geoJson(json_areaMuntang_line_11, {
            pane: 'pane_osm_lines',
            interactive: true,
            style: function (feature) {
                var p = feature.properties || {};
                if (p.waterway) {
                    return { color: '#0284c7', weight: 3.0, opacity: 0.9 };
                }
                if (p.highway === 'residential') {
                    return { color: '#d97706', weight: 2.2, opacity: 0.9 };
                }
                return { color: '#64748b', weight: 2.0, dashArray: '5 3', opacity: 0.85 };
            },
            onEachFeature: function (feature, layer) {
                layer.bindPopup(osmPopupForLine(feature, 'Muntang'), { maxHeight: 320 });
            }
        });
    }

    function createOsmMarker(feature, latlng, colorHex) {
        var p = feature.properties || {};
        var iconClass = 'fa-map-pin';
        if (p.amenity === 'school') { iconClass = 'fa-graduation-cap'; }
        else if (p.amenity === 'place_of_worship') { iconClass = 'fa-star'; }
        else if (p.amenity === 'library') { iconClass = 'fa-book-open'; }
        else if (p.office === 'government') { iconClass = 'fa-building'; }

        var divIcon = L.divIcon({
            className: 'osm-poi-marker',
            html: '<div style="width:24px;height:24px;border-radius:999px;background:' + colorHex +
                ';color:#fff;border:2px solid #fff;box-shadow:0 2px 6px rgba(15,23,42,.3);' +
                'display:flex;align-items:center;justify-content:center;font-size:11px;">' +
                '<i class="fas ' + iconClass + '" style="color:#fff !important;"></i></div>',
            iconSize: [24, 24],
            iconAnchor: [12, 12],
            popupAnchor: [0, -12]
        });
        return L.marker(latlng, { pane: 'pane_osm_points', icon: divIcon });
    }

    if (typeof json_areaKarangtengah_point_9 !== 'undefined' && computeFeatureCount(json_areaKarangtengah_point_9) > 0) {
        osmLayers.ktPoints = L.geoJson(json_areaKarangtengah_point_9, {
            pane: 'pane_osm_points',
            pointToLayer: function (feature, latlng) {
                return createOsmMarker(feature, latlng, '#0f766e');
            },
            onEachFeature: function (feature, layer) {
                layer.bindPopup(osmPopupForPoint(feature, 'Karangtengah'), { maxHeight: 320 });
            }
        });
    }

    if (typeof json_areaMuntang_point_12 !== 'undefined' && computeFeatureCount(json_areaMuntang_point_12) > 0) {
        osmLayers.mtPoints = L.geoJson(json_areaMuntang_point_12, {
            pane: 'pane_osm_points',
            pointToLayer: function (feature, latlng) {
                return createOsmMarker(feature, latlng, '#15803d');
            },
            onEachFeature: function (feature, layer) {
                layer.bindPopup(osmPopupForPoint(feature, 'Muntang'), { maxHeight: 320 });
            }
        });
    }

    /* Register new HOTOSM layers into zoomVisibilityRules & searchLayerConfigs */
    var newZoomRules = [
        { layer: osmLayers.ktBuildings, min: 15, max: 22 },
        { layer: osmLayers.mtBuildings, min: 15, max: 22 },
        { layer: osmLayers.mtLines, min: 13, max: 22 },
        { layer: osmLayers.ktPoints, min: 12, max: 22 },
        { layer: osmLayers.mtPoints, min: 12, max: 22 }
    ];

    newZoomRules.forEach(function (rule) {
        if (!rule.layer) {
            return;
        }
        if (Array.isArray(window.zoomVisibilityRules)) {
            window.zoomVisibilityRules.push(rule);
        } else {
            map.addLayer(rule.layer);
        }
    });

    if (Array.isArray(window.searchLayerConfigs)) {
        if (osmLayers.ktPoints) {
            window.searchLayerConfigs.push({
                layer: osmLayers.ktPoints,
                category: 'OSM Karangtengah',
                fields: ['name', 'amenity', 'office'],
                keywords: 'hotosm osm karangtengah fasilitas',
                minZoom: 16,
                maxZoom: 19
            });
        }
        if (osmLayers.mtPoints) {
            window.searchLayerConfigs.push({
                layer: osmLayers.mtPoints,
                category: 'OSM Muntang',
                fields: ['name', 'amenity', 'operator'],
                keywords: 'hotosm osm muntang perpustakaan fasilitas',
                minZoom: 16,
                maxZoom: 19
            });
        }
        if (osmLayers.mtLines) {
            window.searchLayerConfigs.push({
                layer: osmLayers.mtLines,
                category: 'Jalan/Sungai OSM',
                fields: ['name'],
                keywords: 'hotosm osm muntang sungai jalan klawing',
                minZoom: 15,
                maxZoom: 18
            });
        }
        if (typeof window.resetSearchCache === 'function') {
            window.resetSearchCache();
        }
    }

    if (typeof window.syncZoomVisibleLayers === 'function') {
        window.syncZoomVisibleLayers();
    }

    /* ----------------------------------------------------------------------
       4. Metric Scale, Live Coordinates & Native Quick Layer Control
       ---------------------------------------------------------------------- */
    L.control.scale({
        imperial: false,
        metric: true,
        position: 'bottomleft'
    }).addTo(map);

    var CoordsControl = L.Control.extend({
        options: { position: 'bottomleft' },
        onAdd: function () {
            var div = L.DomUtil.create('div', 'portal-coords-control');
            div.innerHTML = '<span>Zoom <strong>' + map.getZoom() + '</strong></span> &bull; <span>-7.4484, 109.3557</span>';
            this._container = div;
            return div;
        }
    });
    var coordsCtrl = new CoordsControl().addTo(map);
    function updateCoords(latlng) {
        if (!coordsCtrl || !coordsCtrl._container) {
            return;
        }
        var ll = latlng || map.getCenter();
        coordsCtrl._container.innerHTML =
            '<span>Zoom <strong>' + map.getZoom() + '</strong></span> &bull; ' +
            '<span>' + ll.lat.toFixed(5) + ', ' + ll.lng.toFixed(5) + '</span>';
    }
    map.on('mousemove', function (e) { updateCoords(e.latlng); });
    map.on('zoomend moveend', function () { updateCoords(); });

    /* Compact native Leaflet layer control in top-right (synced!) */
    function layerLabel(iconPath, text) {
        return '<img src="' + iconPath + '" alt="" class="layer-control-swatch"><span>' + text + '</span>';
    }
    var baseMaps = {};
    basemapDefs.forEach(function (b) {
        baseMaps[b.fullLabel] = b.layer;
    });

    var layerControlItems = [
        { key: 'poi_lokal', group: 'Detail Lokal', layer: typeof layer_data_petaPoint_27 !== 'undefined' ? layer_data_petaPoint_27 : null, name: 'Titik Lokasi / POI', swatchType: 'img', swatch: 'legend/data_petaPoint_27_BalaiDesa0.png', meta: '24 • Z10+' },
        { key: 'nj', group: 'Detail Lokal', layer: typeof layer_data_petaNJ_26 !== 'undefined' ? layer_data_petaNJ_26 : null, name: 'Nama Jalan & Sungai', swatchType: 'img', swatch: 'legend/data_petaNJ_26_JLUtamaKarangtengah3.png', meta: '23 • Z14+' },
        { key: 'jalan_rt', group: 'Detail Lokal', layer: typeof layer_data_petaJalanRT_24 !== 'undefined' ? layer_data_petaJalanRT_24 : null, name: 'Jalan RT', swatchType: 'img', swatch: 'legend/data_petaJalanRT_24_0.png', meta: '22 • Z14+' },
        { key: 'polygon_rw', group: 'Detail Lokal', layer: typeof layer_data_petaPolygon_23 !== 'undefined' ? layer_data_petaPolygon_23 : null, name: 'Area RW & Lahan', swatchType: 'img', swatch: 'legend/data_petaPolygon_23_RW014.png', meta: '20 • Z9+' },

        { key: 'osm_kt_poly', group: 'HOTOSM / Clip', layer: osmLayers.ktBuildings, name: 'Bangunan Karangtengah', swatchType: 'box', swatch: '#14b8a6', stroke: '#0f766e', meta: formatNumber(computeFeatureCount(typeof json_areaKarangtengah_poly_10 !== 'undefined' ? json_areaKarangtengah_poly_10 : null)) + ' • Z15+', isNew: true },
        { key: 'osm_kt_pt', group: 'HOTOSM / Clip', layer: osmLayers.ktPoints, name: 'Fasilitas Karangtengah', swatchType: 'dot', swatch: '#0f766e', meta: formatNumber(computeFeatureCount(typeof json_areaKarangtengah_point_9 !== 'undefined' ? json_areaKarangtengah_point_9 : null)) + ' • Z12+', isNew: true },
        { key: 'osm_mt_poly', group: 'HOTOSM / Clip', layer: osmLayers.mtBuildings, name: 'Bangunan Muntang', swatchType: 'box', swatch: '#4ade80', stroke: '#15803d', meta: formatNumber(computeFeatureCount(typeof json_areaMuntang_poly_13 !== 'undefined' ? json_areaMuntang_poly_13 : null)) + ' • Z15+', isNew: true },
        { key: 'osm_mt_line', group: 'HOTOSM / Clip', layer: osmLayers.mtLines, name: 'Jalan & Sungai Muntang', swatchType: 'line', swatch: '#d97706', meta: formatNumber(computeFeatureCount(typeof json_areaMuntang_line_11 !== 'undefined' ? json_areaMuntang_line_11 : null)) + ' • Z13+', isNew: true },
        { key: 'osm_mt_pt', group: 'HOTOSM / Clip', layer: osmLayers.mtPoints, name: 'Fasilitas Muntang', swatchType: 'dot', swatch: '#15803d', meta: formatNumber(computeFeatureCount(typeof json_areaMuntang_point_12 !== 'undefined' ? json_areaMuntang_point_12 : null)) + ' • Z12+', isNew: true },

        { key: 'desa_kt', group: 'Batas Desa Fokus', layer: focusDesaDefs[0].layer, name: 'Desa Karangtengah', swatchType: 'box', swatch: focusDesaDefs[0].fill, stroke: focusDesaDefs[0].stroke, meta: 'Fokus' },
        { key: 'desa_sum', group: 'Batas Desa Fokus', layer: focusDesaDefs[1].layer, name: 'Desa Sumilir', swatchType: 'box', swatch: focusDesaDefs[1].fill, stroke: focusDesaDefs[1].stroke, meta: 'Fokus' },
        { key: 'desa_kal', group: 'Batas Desa Fokus', layer: focusDesaDefs[2].layer, name: 'Desa Kalialang', swatchType: 'box', swatch: focusDesaDefs[2].fill, stroke: focusDesaDefs[2].stroke, meta: 'Fokus' },
        { key: 'desa_gam', group: 'Batas Desa Fokus', layer: focusDesaDefs[3].layer, name: 'Desa Gambarsari', swatchType: 'box', swatch: focusDesaDefs[3].fill, stroke: focusDesaDefs[3].stroke, meta: 'Fokus' },
        { key: 'desa_mun', group: 'Batas Desa Fokus', layer: focusDesaDefs[4].layer, name: 'Desa Muntang', swatchType: 'box', swatch: focusDesaDefs[4].fill, stroke: focusDesaDefs[4].stroke, meta: 'Fokus' },

        { key: 'desa_other', group: 'Administrasi', layer: otherDesaGroup, name: '14 Desa Lainnya', swatchType: 'box', swatch: '#cbd5e1', stroke: '#64748b', meta: '14 desa' },
        { key: 'adm_25k', group: 'Administrasi', layer: typeof layer_data_petaADMINISTRASIDESA_AR_25K_1 !== 'undefined' ? layer_data_petaADMINISTRASIDESA_AR_25K_1 : null, name: 'Administrasi 19 Desa', swatchType: 'img', swatch: 'legend/data_petaADMINISTRASIDESA_AR_25K_1.png', meta: '25K' },
        { key: 'batas_kec', group: 'Administrasi', layer: typeof layer_data_petabatas_kecamatan_kemangkon_3 !== 'undefined' ? layer_data_petabatas_kecamatan_kemangkon_3 : null, name: 'Batas Kec. Kemangkon', swatchType: 'img', swatch: 'legend/data_petabatas_kecamatan_kemangkon_3.png', meta: 'Utama' }
    ].filter(function (it) { return !!it.layer; });

    var overlayMaps = {};
    layerControlItems.forEach(function (it) {
        var label = it.swatchType === 'img'
            ? layerLabel(it.swatch, it.name)
            : '<span style="display:inline-block;width:13px;height:13px;border-radius:3px;background:' + it.swatch + ';border:1.5px solid ' + (it.stroke || it.swatch) + ';flex-shrink:0;"></span><span>' + it.name + '</span>';
        overlayMaps[label] = it.layer;
    });

    L.control.layers(baseMaps, overlayMaps, {
        collapsed: true,
        position: 'topright'
    }).addTo(map);

    /* Sync userHidden flag + sidebar checkboxes with any layeradd/layerremove */
    map.on('overlayremove', function (e) {
        if (e.layer && !e.layer._autoZoomToggle) {
            e.layer._userHidden = true;
        }
        syncSidebarCheckboxes();
    });
    map.on('overlayadd', function (e) {
        if (e.layer) {
            e.layer._userHidden = false;
        }
        syncSidebarCheckboxes();
    });
    map.on('baselayerchange', function (e) {
        var found = basemapDefs.filter(function (b) { return b.layer === e.layer; })[0];
        if (found) {
            activeBasemapId = found.id;
            var btns = document.querySelectorAll('.basemap-btn');
            Array.prototype.forEach.call(btns, function (btn) {
                btn.classList.toggle('is-active', btn.getAttribute('data-basemap') === found.id);
            });
        }
    });

    /* ----------------------------------------------------------------------
       5. Clean & Informative Popups for Existing Raw qgis2web Tables
       ---------------------------------------------------------------------- */
    map.on('popupopen', function (e) {
        var contentNode = e.popup && e.popup._contentNode;
        if (!contentNode) {
            return;
        }
        /* Skip custom popup-card markup */
        if (contentNode.querySelector('.popup-card')) {
            e.popup.update();
            return;
        }
        var table = contentNode.querySelector('table');
        if (!table) {
            return;
        }
        var rows = Array.prototype.slice.call(table.querySelectorAll('tr'));
        var visibleRows = [];
        rows.forEach(function (row) {
            var hasMedia = row.querySelector('img, audio, video');
            var text = row.textContent ? row.textContent.trim() : '';
            if (!hasMedia && text === '') {
                row.classList.add('popup-empty-row');
                if (row.parentNode) {
                    row.parentNode.removeChild(row);
                }
            } else {
                visibleRows.push(row);
            }
        });

        /* Promote title above numeric FID */
        if (visibleRows.length >= 2) {
            var firstText = visibleRows[0].textContent ? visibleRows[0].textContent.trim() : '';
            if (/^\d+$/.test(firstText)) {
                var fidCell = visibleRows[0].querySelector('td, th');
                if (fidCell) {
                    fidCell.textContent = 'ID Fitur: #' + firstText;
                }
                var tbody = visibleRows[0].parentNode;
                if (tbody) {
                    tbody.insertBefore(visibleRows[1], visibleRows[0]);
                }
            }
        }
        e.popup.update();
    });

    /* ----------------------------------------------------------------------
       6. Render Sidebar Tabs: Profil & Desa, Layer, Legenda
       ---------------------------------------------------------------------- */
    var stats = {
        totalDesa: computeFeatureCount(typeof json_data_petaADMINISTRASIDESA_AR_25K_1 !== 'undefined' ? json_data_petaADMINISTRASIDESA_AR_25K_1 : null) || 19,
        fokusDesa: focusDesaDefs.length,
        bangunanKt: computeFeatureCount(typeof json_areaKarangtengah_poly_10 !== 'undefined' ? json_areaKarangtengah_poly_10 : null),
        bangunanMt: computeFeatureCount(typeof json_areaMuntang_poly_13 !== 'undefined' ? json_areaMuntang_poly_13 : null),
        poiLokal: computeFeatureCount(typeof json_data_petaPoint_27 !== 'undefined' ? json_data_petaPoint_27 : null),
        poiOsmKt: computeFeatureCount(typeof json_areaKarangtengah_point_9 !== 'undefined' ? json_areaKarangtengah_point_9 : null),
        poiOsmMt: computeFeatureCount(typeof json_areaMuntang_point_12 !== 'undefined' ? json_areaMuntang_point_12 : null),
        jalanNj: computeFeatureCount(typeof json_data_petaNJ_26 !== 'undefined' ? json_data_petaNJ_26 : null),
        jalanRt: computeFeatureCount(typeof json_data_petaJalanRT_24 !== 'undefined' ? json_data_petaJalanRT_24 : null),
        jalanOsmMt: computeFeatureCount(typeof json_areaMuntang_line_11 !== 'undefined' ? json_areaMuntang_line_11 : null),
        areaRw: computeFeatureCount(typeof json_data_petaPolygon_23 !== 'undefined' ? json_data_petaPolygon_23 : null),
        luasKecHa: computeGeoJsonAreaHa(typeof json_data_petabatas_kecamatan_kemangkon_3 !== 'undefined' ? json_data_petabatas_kecamatan_kemangkon_3 : null)
    };
    var totalBangunanOsm = stats.bangunanKt + stats.bangunanMt;
    var totalPoi = stats.poiLokal + stats.poiOsmKt + stats.poiOsmMt;
    var totalRuas = stats.jalanNj + stats.jalanRt + stats.jalanOsmMt;

    /* Helper: Zoom smoothly to a desa layer and highlight briefly */
    var activeDesaBtn = null;
    function zoomToVillage(name, layer, opts) {
        if (!layer) {
            return;
        }
        opts = opts || {};
        layer._userHidden = false;
        if (opts.ensureGroup && !map.hasLayer(opts.ensureGroup)) {
            map.addLayer(opts.ensureGroup);
        }
        if (!opts.ensureGroup && !map.hasLayer(layer)) {
            map.addLayer(layer);
        }
        if (typeof layer.getBounds === 'function') {
            var b = layer.getBounds();
            if (b.isValid()) {
                map.flyToBounds(b, {
                    padding: [window.innerWidth > 768 ? 80 : 36, window.innerWidth > 768 ? 60 : 36],
                    maxZoom: 16,
                    duration: 0.75
                });
                setTimeout(function () {
                    layer.eachLayer(function (sub) {
                        if (typeof sub.openPopup === 'function') {
                            sub.openPopup();
                        }
                    });
                }, 760);
            }
        }
        /* Highlight selected card */
        if (activeDesaBtn) {
            activeDesaBtn.classList.remove('is-selected');
        }
        if (opts.btn) {
            opts.btn.classList.add('is-selected');
            activeDesaBtn = opts.btn;
        }
        if (window.innerWidth <= 768) {
            setSidebarOpen(false);
        }
        showToast('Menampilkan Desa ' + name);
    }

    /* Tab 1: Profil & Desa */
    var tabProfil = document.getElementById('tab-profil');
    if (tabProfil) {
        var focusCardsHtml = focusDesaDefs.map(function (d) {
            var areaHa = computeGeoJsonAreaHa(d.data);
            var extraParts = [];
            if (d.id === 'karangtengah') {
                if (stats.bangunanKt) extraParts.push(formatNumber(stats.bangunanKt) + ' bangunan');
                if (stats.poiLokal + stats.poiOsmKt) extraParts.push(formatNumber(stats.poiLokal + stats.poiOsmKt) + ' POI');
            } else if (d.id === 'muntang') {
                if (stats.bangunanMt) extraParts.push(formatNumber(stats.bangunanMt) + ' bangunan');
                if (stats.jalanOsmMt) extraParts.push(formatNumber(stats.jalanOsmMt) + ' jalur OSM');
            }
            var metaText = extraParts.length ? extraParts.join(' • ') : d.detailNote;
            return '<button type="button" class="desa-card" data-focus-desa="' + d.id + '">' +
                '<span class="desa-swatch" style="background:' + d.fill + ';border:2px solid ' + d.stroke + ';"></span>' +
                '<span class="desa-info">' +
                    '<span class="desa-name-row">' +
                        '<span class="desa-name">Desa ' + escapeHtml(d.name) + '</span>' +
                        '<span class="desa-area">' + formatArea(areaHa) + '</span>' +
                    '</span>' +
                    '<span class="desa-meta">' + escapeHtml(metaText) + '</span>' +
                '</span>' +
                '<i class="fas fa-location-arrow desa-go" aria-hidden="true"></i>' +
                '</button>';
        }).join('');

        var otherChipsHtml = otherDesaDefs.map(function (d, idx) {
            return '<button type="button" class="other-desa-chip" data-other-idx="' + idx + '" title="Zoom ke Desa ' + escapeHtml(d.name) + '">' +
                escapeHtml(d.name) + '</button>';
        }).join('');

        tabProfil.innerHTML =
            '<div class="profile-hero">' +
                '<span class="profile-hero-badge"><i class="fas fa-map-pin"></i> Kab. Purbalingga &bull; Jawa Tengah</span>' +
                '<h2 class="profile-hero-title">Profil Wilayah Kecamatan Kemangkon</h2>' +
                '<p class="profile-hero-desc">Portal peta interaktif <strong>' + stats.totalDesa + ' desa</strong> dengan cakupan luas poligon sekitar <strong>' + formatArea(stats.luasKecHa) + '</strong>, dilengkapi data batas 25K, fasilitas lokal, serta lapisan bangunan &amp; jaringan HOTOSM.</p>' +
            '</div>' +

            '<div class="section-block">' +
                '<div class="section-header">' +
                    '<h3 class="section-title">Ringkasan Statistik Layer</h3>' +
                    '<span class="section-pill">Data Aktif</span>' +
                '</div>' +
                '<div class="stats-grid">' +
                    '<div class="stat-card">' +
                        '<div class="stat-value">' + formatNumber(stats.totalDesa) + '</div>' +
                        '<div class="stat-label">Desa Administrasi</div>' +
                        '<div class="stat-sub">' + stats.fokusDesa + ' desa fokus</div>' +
                    '</div>' +
                    '<div class="stat-card">' +
                        '<div class="stat-value">' + formatNumber(totalBangunanOsm) + '</div>' +
                        '<div class="stat-label">Bangunan OSM</div>' +
                        '<div class="stat-sub">KT ' + stats.bangunanKt + ' &bull; MT ' + stats.bangunanMt + '</div>' +
                    '</div>' +
                    '<div class="stat-card">' +
                        '<div class="stat-value">' + formatNumber(totalPoi) + '</div>' +
                        '<div class="stat-label">Titik Lokasi / POI</div>' +
                        '<div class="stat-sub">' + stats.poiLokal + ' lokal &bull; ' + (stats.poiOsmKt + stats.poiOsmMt) + ' OSM</div>' +
                    '</div>' +
                    '<div class="stat-card">' +
                        '<div class="stat-value">' + formatNumber(totalRuas) + '</div>' +
                        '<div class="stat-label">Jalan &amp; Sungai</div>' +
                        '<div class="stat-sub">' + stats.areaRw + ' area RW &amp; lahan</div>' +
                    '</div>' +
                '</div>' +
            '</div>' +

            '<div class="section-block">' +
                '<div class="section-header">' +
                    '<h3 class="section-title">Zoom ke Desa Fokus</h3>' +
                    '<span class="section-pill">5 Desa</span>' +
                '</div>' +
                '<div class="desa-list">' + focusCardsHtml + '</div>' +
            '</div>' +

            '<div class="section-block">' +
                '<button type="button" id="btn-toggle-other-desa" class="other-desa-toggle" aria-expanded="false">' +
                    '<span>Lihat ' + otherDesaDefs.length + ' Desa Lainnya di Kec. Kemangkon</span>' +
                    '<i class="fas fa-chevron-down" aria-hidden="true"></i>' +
                '</button>' +
                '<div id="other-desa-grid" class="other-desa-grid">' + otherChipsHtml + '</div>' +
            '</div>' +

            '<div class="info-note">' +
                '<strong>Catatan Data:</strong> Estimasi luas dihitung dari geometri batas administrasi 1:25.000 pada layer lokal. Layer detail (bangunan, jalan RT, dan POI) muncul otomatis saat zoom mendekat agar peta tetap ringan dan terbaca.' +
            '</div>';

        Array.prototype.forEach.call(tabProfil.querySelectorAll('[data-focus-desa]'), function (btn) {
            btn.addEventListener('click', function () {
                var id = btn.getAttribute('data-focus-desa');
                var def = focusDesaDefs.filter(function (d) { return d.id === id; })[0];
                if (def) {
                    zoomToVillage(def.name, def.layer, { btn: btn });
                }
            });
        });

        var toggleOtherBtn = document.getElementById('btn-toggle-other-desa');
        var otherGrid = document.getElementById('other-desa-grid');
        if (toggleOtherBtn && otherGrid) {
            toggleOtherBtn.addEventListener('click', function () {
                var open = otherGrid.classList.toggle('is-open');
                toggleOtherBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
            });
        }

        Array.prototype.forEach.call(tabProfil.querySelectorAll('[data-other-idx]'), function (chip) {
            chip.addEventListener('click', function () {
                var idx = Number(chip.getAttribute('data-other-idx'));
                var def = otherDesaDefs[idx];
                if (def) {
                    zoomToVillage(def.name, def.layer, { ensureGroup: otherDesaGroup, btn: chip });
                }
            });
        });
    }

    /* Tab 2: Layer Controls */
    var tabLayers = document.getElementById('tab-layers');
    if (tabLayers) {
        var basemapHtml = basemapDefs.map(function (b) {
            return '<button type="button" class="basemap-btn' + (b.id === activeBasemapId ? ' is-active' : '') + '" data-basemap="' + b.id + '">' +
                '<i class="fas ' + b.icon + '" aria-hidden="true"></i>' +
                '<span>' + escapeHtml(b.label) + '</span>' +
                '</button>';
        }).join('');

        var groupOrder = ['HOTOSM / Clip', 'Detail Lokal', 'Batas Desa Fokus', 'Administrasi'];
        var groupsHtml = groupOrder.map(function (gName) {
            var items = layerControlItems.filter(function (it) { return it.group === gName; });
            if (!items.length) {
                return '';
            }
            var rows = items.map(function (it) {
                var swatchHtml = '';
                if (it.swatchType === 'img') {
                    swatchHtml = '<img src="' + it.swatch + '" alt="" class="layer-swatch-img">';
                } else if (it.swatchType === 'box') {
                    swatchHtml = '<span class="layer-swatch-box" style="background:' + it.swatch + ';border:1.5px solid ' + (it.stroke || it.swatch) + ';"></span>';
                } else if (it.swatchType === 'line') {
                    swatchHtml = '<span class="layer-swatch-line" style="background:' + it.swatch + ';"></span>';
                } else {
                    swatchHtml = '<span class="layer-swatch-dot" style="background:' + it.swatch + ';"></span>';
                }
                var checkedAttr = (map.hasLayer(it.layer) || !it.layer._userHidden) ? ' checked' : '';
                return '<label class="layer-item-row">' +
                    '<input type="checkbox" data-layer-key="' + it.key + '"' + checkedAttr + '>' +
                    swatchHtml +
                    '<span class="layer-item-label">' + escapeHtml(it.name) + '</span>' +
                    '<span class="layer-item-meta' + (it.isNew ? ' is-new' : '') + '">' + escapeHtml(it.meta) + '</span>' +
                    '</label>';
            }).join('');

            return '<div class="layer-group-card">' +
                '<div class="layer-group-head"><span>' + escapeHtml(gName) + '</span><span>' + items.length + ' layer</span></div>' +
                rows +
                '</div>';
        }).join('');

        tabLayers.innerHTML =
            '<div class="section-block">' +
                '<div class="section-header"><h3 class="section-title">Peta Dasar</h3></div>' +
                '<div class="basemap-grid">' + basemapHtml + '</div>' +
            '</div>' +

            '<div class="section-block">' +
                '<div class="opacity-box">' +
                    '<div class="opacity-row"><span>Transparansi Area Desa</span><span id="opacity-value">' + Math.round(areaOpacityFactor * 100) + '%</span></div>' +
                    '<input type="range" id="area-opacity-slider" class="opacity-slider" min="0" max="75" step="1" value="' + Math.round(areaOpacityFactor * 100) + '">' +
                '</div>' +
            '</div>' +

            '<div class="layer-quick-actions">' +
                '<button type="button" id="btn-show-all-layers" class="mini-btn"><i class="fas fa-eye"></i> Tampilkan Semua</button>' +
                '<button type="button" id="btn-compact-layers" class="mini-btn"><i class="fas fa-filter"></i> Mode Ringkas</button>' +
            '</div>' +

            groupsHtml;

        Array.prototype.forEach.call(tabLayers.querySelectorAll('.basemap-btn'), function (btn) {
            btn.addEventListener('click', function () {
                setBasemap(btn.getAttribute('data-basemap'));
            });
        });

        var slider = document.getElementById('area-opacity-slider');
        var sliderVal = document.getElementById('opacity-value');
        if (slider) {
            slider.addEventListener('input', function () {
                areaOpacityFactor = Number(slider.value) / 100;
                if (sliderVal) {
                    sliderVal.textContent = slider.value + '%';
                }
                applyAreaStyles();
            });
        }

        Array.prototype.forEach.call(tabLayers.querySelectorAll('input[data-layer-key]'), function (cb) {
            cb.addEventListener('change', function () {
                var key = cb.getAttribute('data-layer-key');
                var def = layerControlItems.filter(function (it) { return it.key === key; })[0];
                if (!def || !def.layer) {
                    return;
                }
                if (cb.checked) {
                    def.layer._userHidden = false;
                    if (!map.hasLayer(def.layer)) {
                        map.addLayer(def.layer);
                    }
                } else {
                    def.layer._userHidden = true;
                    if (map.hasLayer(def.layer)) {
                        map.removeLayer(def.layer);
                    }
                }
            });
        });

        var btnShowAll = document.getElementById('btn-show-all-layers');
        if (btnShowAll) {
            btnShowAll.addEventListener('click', function () {
                layerControlItems.forEach(function (it) {
                    it.layer._userHidden = false;
                    if (!map.hasLayer(it.layer)) {
                        map.addLayer(it.layer);
                    }
                });
                syncSidebarCheckboxes();
                showToast('Semua layer ditampilkan');
            });
        }

        var btnCompact = document.getElementById('btn-compact-layers');
        if (btnCompact) {
            btnCompact.addEventListener('click', function () {
                var keepKeys = { batas_kec: true, desa_kt: true, desa_sum: true, desa_kal: true, desa_gam: true, desa_mun: true, poi_lokal: true, osm_kt_pt: true, osm_mt_pt: true };
                layerControlItems.forEach(function (it) {
                    if (keepKeys[it.key]) {
                        it.layer._userHidden = false;
                        if (!map.hasLayer(it.layer)) map.addLayer(it.layer);
                    } else {
                        it.layer._userHidden = true;
                        if (map.hasLayer(it.layer)) map.removeLayer(it.layer);
                    }
                });
                syncSidebarCheckboxes();
                showToast('Mode ringkas diaktifkan');
            });
        }
    }

    function syncSidebarCheckboxes() {
        var cbs = document.querySelectorAll('#tab-layers input[data-layer-key]');
        Array.prototype.forEach.call(cbs, function (cb) {
            var key = cb.getAttribute('data-layer-key');
            var def = layerControlItems.filter(function (it) { return it.key === key; })[0];
            if (def && def.layer) {
                cb.checked = !def.layer._userHidden;
            }
        });
    }
    syncSidebarCheckboxes();

    /* Tab 3: Legend (preserving all existing PNG mappings in legend/) */
    var tabLegend = document.getElementById('tab-legend');
    if (tabLegend) {
        var legendSections = [
            {
                title: 'Titik Lokasi / POI Lokal (PNG)',
                items: [
                    { type: 'img', icon: 'legend/data_petaPoint_27_BalaiDesa0.png', label: 'Balai Desa' },
                    { type: 'img', icon: 'legend/data_petaPoint_27_Masjid1.png', label: 'Masjid' },
                    { type: 'img', icon: 'legend/data_petaPoint_27_Mushola11.png', label: 'Mushola' },
                    { type: 'img', icon: 'legend/data_petaPoint_27_Puskesmas4.png', label: 'Puskesmas' },
                    { type: 'img', icon: 'legend/data_petaPoint_27_SDN1Karangtengah5.png', label: 'SD / Sekolah' },
                    { type: 'img', icon: 'legend/data_petaPoint_27_SMP8Kemangkon6.png', label: 'SMP 8 Kemangkon' },
                    { type: 'img', icon: 'legend/data_petaPoint_27_MIM1Karangtengah2.png', label: 'MIM 1 Karangtengah' },
                    { type: 'img', icon: 'legend/data_petaPoint_27_RumahSaya10.png', label: 'Rumah / RT / RW' },
                    { type: 'img', icon: 'legend/data_petaPoint_27_Toko7.png', label: 'Toko / Konter' },
                    { type: 'img', icon: 'legend/data_petaPoint_27_WarungMakan23.png', label: 'Warung Makan' },
                    { type: 'img', icon: 'legend/data_petaPoint_27_Lapangan20.png', label: 'Lapangan' },
                    { type: 'img', icon: 'legend/data_petaPoint_27_Selipanpadi22.png', label: 'Selipan Padi' },
                    { type: 'img', icon: 'legend/data_petaPoint_27_Pemakaman3.png', label: 'Pemakaman' },
                    { type: 'img', icon: 'legend/data_petaPoint_27_BakulKopi12.png', label: 'Bakul Kopi' }
                ]
            },
            {
                title: 'Data HOTOSM / Hasil Clip',
                items: [
                    { type: 'box', fill: '#14b8a6', stroke: '#0f766e', label: 'Bangunan Karangtengah' },
                    { type: 'box', fill: '#4ade80', stroke: '#15803d', label: 'Bangunan Muntang' },
                    { type: 'dot', fill: '#0f766e', label: 'Fasilitas OSM KT' },
                    { type: 'dot', fill: '#15803d', label: 'Fasilitas OSM Muntang' },
                    { type: 'line', fill: '#d97706', label: 'Jalan OSM Muntang' },
                    { type: 'line', fill: '#0284c7', label: 'Sungai (Kali Klawing)' }
                ]
            },
            {
                title: 'Jalan & Perairan Lokal',
                items: [
                    { type: 'img', icon: 'legend/data_petaNJ_26_JLUtamaKarangtengah3.png', label: 'Jl. Utama' },
                    { type: 'img', icon: 'legend/data_petaNJ_26_JLBalaiDesa0.png', label: 'Jl. Balai Desa' },
                    { type: 'img', icon: 'legend/data_petaNJ_26_JLsetapak1.png', label: 'Jl. Setapak' },
                    { type: 'img', icon: 'legend/data_petaNJ_26_JLSetapakKecepit2.png', label: 'Jl. Kecepit' },
                    { type: 'img', icon: 'legend/data_petaJalanRT_24_0.png', label: 'Jalan RT' },
                    { type: 'img', icon: 'legend/data_petaNJ_26_sungai4.png', label: 'Sungai' }
                ]
            },
            {
                title: 'Area & Batas Desa Fokus',
                items: [
                    { type: 'box', fill: '#14b8a6', stroke: '#0d9488', label: 'Karangtengah' },
                    { type: 'box', fill: '#fb923c', stroke: '#ea580c', label: 'Sumilir' },
                    { type: 'box', fill: '#60a5fa', stroke: '#2563eb', label: 'Kalialang' },
                    { type: 'box', fill: '#a78bfa', stroke: '#7c3aed', label: 'Gambarsari' },
                    { type: 'box', fill: '#4ade80', stroke: '#16a34a', label: 'Muntang' },
                    { type: 'img', icon: 'legend/data_petaPolygon_23_RW014.png', label: 'Area RW' },
                    { type: 'img', icon: 'legend/data_petaPolygon_23_sawah14.png', label: 'Sawah' },
                    { type: 'img', icon: 'legend/data_petaPolygon_23_LapKarangtengah1.png', label: 'Lapangan' },
                    { type: 'img', icon: 'legend/data_petaPolygon_23_Makam2.png', label: 'Makam' },
                    { type: 'img', icon: 'legend/data_petabatas_kecamatan_kemangkon_3.png', label: 'Batas Kec.' }
                ]
            }
        ];

        tabLegend.innerHTML = legendSections.map(function (sec) {
            var itemsHtml = sec.items.map(function (it) {
                var swatch = '';
                if (it.type === 'img') {
                    swatch = '<img src="' + it.icon + '" alt="' + escapeHtml(it.label) + '">';
                } else if (it.type === 'box') {
                    swatch = '<span class="layer-swatch-box" style="background:' + it.fill + ';border:1.5px solid ' + (it.stroke || it.fill) + ';"></span>';
                } else if (it.type === 'line') {
                    swatch = '<span class="layer-swatch-line" style="background:' + it.fill + ';"></span>';
                } else {
                    swatch = '<span class="layer-swatch-dot" style="background:' + it.fill + ';"></span>';
                }
                return '<div class="legend-item">' + swatch + '<span title="' + escapeHtml(it.label) + '">' + escapeHtml(it.label) + '</span></div>';
            }).join('');
            return '<div class="legend-section">' +
                '<h3 class="legend-section-title">' + escapeHtml(sec.title) + '</h3>' +
                '<div class="legend-grid">' + itemsHtml + '</div>' +
                '</div>';
        }).join('') +
        '<div class="legend-note">Gunakan tab <strong>Layer</strong> untuk mengatur visibilitas maupun transparansi area desa, atau klik ikon kanan atas untuk kontrol cepat.</div>';
    }

    /* ----------------------------------------------------------------------
       7. Sidebar Open/Close, Tab Switching & Header Actions
       ---------------------------------------------------------------------- */
    var appShell = document.getElementById('app-shell');
    var sidebar = document.getElementById('portal-sidebar');
    var backdrop = document.getElementById('sidebar-backdrop');
    var btnSidebar = document.getElementById('btn-toggle-sidebar');
    var btnCloseSidebar = document.getElementById('btn-close-sidebar');
    var btnReset = document.getElementById('btn-reset-view');
    var btnLegend = document.getElementById('btn-toggle-legend');
    var tabButtons = Array.prototype.slice.call(document.querySelectorAll('.sidebar-tab'));
    var tabPanels = Array.prototype.slice.call(document.querySelectorAll('.sidebar-panel'));

    function activateTab(tabName) {
        tabButtons.forEach(function (btn) {
            var active = btn.getAttribute('data-tab') === tabName;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        tabPanels.forEach(function (panel) {
            panel.classList.toggle('is-active', panel.id === 'tab-' + tabName);
        });
        if (btnLegend) {
            var isLegendActive = appShell && appShell.classList.contains('sidebar-open') && tabName === 'legend';
            btnLegend.setAttribute('aria-expanded', isLegendActive ? 'true' : 'false');
        }
    }

    function setSidebarOpen(open, targetTab) {
        if (!appShell) {
            return;
        }
        appShell.classList.toggle('sidebar-open', open);
        if (btnSidebar) {
            btnSidebar.classList.toggle('header-btn-active', open);
            btnSidebar.setAttribute('aria-expanded', open ? 'true' : 'false');
        }
        if (targetTab) {
            activateTab(targetTab);
        }
        if (btnLegend) {
            var activeLegend = open && document.getElementById('tab-legend') && document.getElementById('tab-legend').classList.contains('is-active');
            btnLegend.setAttribute('aria-expanded', activeLegend ? 'true' : 'false');
        }
    }

    /* On mobile screens start with sidebar collapsed so map fills screen */
    if (window.innerWidth <= 768) {
        setSidebarOpen(false);
    }

    tabButtons.forEach(function (btn) {
        btn.addEventListener('click', function () {
            activateTab(btn.getAttribute('data-tab'));
        });
    });

    if (btnSidebar) {
        btnSidebar.addEventListener('click', function () {
            var isOpen = appShell && appShell.classList.contains('sidebar-open');
            setSidebarOpen(!isOpen);
        });
    }

    if (btnCloseSidebar) {
        btnCloseSidebar.addEventListener('click', function () {
            setSidebarOpen(false);
        });
    }

    if (backdrop) {
        backdrop.addEventListener('click', function () {
            setSidebarOpen(false);
        });
    }

    if (btnLegend) {
        btnLegend.addEventListener('click', function () {
            var isOpen = appShell && appShell.classList.contains('sidebar-open');
            var legendActive = document.getElementById('tab-legend') && document.getElementById('tab-legend').classList.contains('is-active');
            if (isOpen && legendActive) {
                setSidebarOpen(false);
            } else {
                setSidebarOpen(true, 'legend');
            }
        });
    }

    if (btnReset) {
        btnReset.addEventListener('click', function () {
            map.flyToBounds(INITIAL_BOUNDS, { duration: 0.65 });
            if (activeDesaBtn) {
                activeDesaBtn.classList.remove('is-selected');
                activeDesaBtn = null;
            }
            showToast('Tampilan peta direset ke awal');
        });
    }

    if (sidebar) {
        L.DomEvent.disableClickPropagation(sidebar);
        L.DomEvent.disableScrollPropagation(sidebar);
    }

    /* Close mobile drawer on Escape key */
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && appShell && appShell.classList.contains('sidebar-open') && window.innerWidth <= 768) {
            setSidebarOpen(false);
        }
    });

    /* Keep Leaflet map sized properly on load/resize */
    window.addEventListener('resize', function () {
        map.invalidateSize();
    });
    setTimeout(function () {
        map.invalidateSize();
    }, 120);
})();
