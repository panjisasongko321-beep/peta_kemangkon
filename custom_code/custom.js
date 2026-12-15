/* Modern Web Map UI enhancements for Peta Wilayah Kecamatan Kemangkon */
(function () {
    if (typeof map === 'undefined' || typeof L === 'undefined') {
        return;
    }

    var INITIAL_BOUNDS = [
        [-7.46277343637759, 109.3285989083266],
        [-7.43396057963804, 109.38278924273291]
    ];

    /* 1. Metric Scale Control */
    L.control.scale({
        imperial: false,
        metric: true,
        position: 'bottomleft'
    }).addTo(map);

    /* 2. Collapsible Layer Control with Legend Swatches */
    function layerLabel(iconPath, text) {
        return '<img src="' + iconPath + '" alt="" class="layer-control-swatch"><span>' + text + '</span>';
    }

    var baseMaps = {};
    if (typeof layer_GoogleMaps_0 !== 'undefined') {
        baseMaps['Google Maps'] = layer_GoogleMaps_0;
    }

    var overlayMaps = {};
    var overlayDefs = [
        { ref: typeof layer_data_petaPoint_27 !== 'undefined' ? layer_data_petaPoint_27 : null, icon: 'legend/data_petaPoint_27_BalaiDesa0.png', name: 'Titik Lokasi / POI' },
        { ref: typeof layer_data_petaNJ_26 !== 'undefined' ? layer_data_petaNJ_26 : null, icon: 'legend/data_petaNJ_26_JLUtamaKarangtengah3.png', name: 'Nama Jalan &amp; Sungai' },
        { ref: typeof layer_data_petaJalanRT_24 !== 'undefined' ? layer_data_petaJalanRT_24 : null, icon: 'legend/data_petaJalanRT_24_0.png', name: 'Jalan RT' },
        { ref: typeof layer_data_petaPolygon_23 !== 'undefined' ? layer_data_petaPolygon_23 : null, icon: 'legend/data_petaPolygon_23_RW014.png', name: 'Area RW &amp; Lahan' },
        { ref: typeof layer_data_petaDesaKarangtengahadministrasidesa_ar_25k_22 !== 'undefined' ? layer_data_petaDesaKarangtengahadministrasidesa_ar_25k_22 : null, icon: 'legend/data_petaDesaKarangtengahadministrasidesa_ar_25k_22.png', name: 'Desa Karangtengah' },
        { ref: typeof layer_data_petadesa_gambarsariadministrasidesa_ar_25k_6 !== 'undefined' ? layer_data_petadesa_gambarsariadministrasidesa_ar_25k_6 : null, icon: 'legend/data_petadesa_gambarsariadministrasidesa_ar_25k_6.png', name: 'Desa Gambarsari' },
        { ref: typeof layer_data_petadesa_kalialangadministrasidesa_ar_25k_8 !== 'undefined' ? layer_data_petadesa_kalialangadministrasidesa_ar_25k_8 : null, icon: 'legend/data_petadesa_kalialangadministrasidesa_ar_25k_8.png', name: 'Desa Kalialang' },
        { ref: typeof layer_data_petadesa_muntangadministrasidesa_ar_25k_15 !== 'undefined' ? layer_data_petadesa_muntangadministrasidesa_ar_25k_15 : null, icon: 'legend/data_petadesa_muntangadministrasidesa_ar_25k_15.png', name: 'Desa Muntang' },
        { ref: typeof layer_data_petadesa_Sumiliradministrasidesa_ar_25k_20 !== 'undefined' ? layer_data_petadesa_Sumiliradministrasidesa_ar_25k_20 : null, icon: 'legend/data_petadesa_Sumiliradministrasidesa_ar_25k_20.png', name: 'Desa Sumilir' },
        { ref: typeof layer_data_petaADMINISTRASIDESA_AR_25K_1 !== 'undefined' ? layer_data_petaADMINISTRASIDESA_AR_25K_1 : null, icon: 'legend/data_petaADMINISTRASIDESA_AR_25K_1.png', name: 'Administrasi Desa' },
        { ref: typeof layer_data_petabatas_kecamatan_kemangkon_3 !== 'undefined' ? layer_data_petabatas_kecamatan_kemangkon_3 : null, icon: 'legend/data_petabatas_kecamatan_kemangkon_3.png', name: 'Batas Kec. Kemangkon' }
    ];

    overlayDefs.forEach(function (item) {
        if (item.ref) {
            overlayMaps[layerLabel(item.icon, item.name)] = item.ref;
        }
    });

    if (Object.keys(baseMaps).length || Object.keys(overlayMaps).length) {
        L.control.layers(baseMaps, overlayMaps, {
            collapsed: true,
            position: 'topright'
        }).addTo(map);
    }

    map.on('overlayremove', function (e) {
        if (e.layer && !e.layer._autoZoomToggle) {
            e.layer._userHidden = true;
        }
    });

    map.on('overlayadd', function (e) {
        if (e.layer) {
            e.layer._userHidden = false;
        }
    });

    /* 3. Clean Popups: remove empty rows & promote feature title to top row */
    map.on('popupopen', function (e) {
        var contentNode = e.popup && e.popup._contentNode;
        if (!contentNode) {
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

    /* 4. Header Buttons & Legend Panel */
    var btnReset = document.getElementById('btn-reset-view');
    if (btnReset) {
        btnReset.addEventListener('click', function () {
            map.fitBounds(INITIAL_BOUNDS);
        });
    }

    var legendPanel = document.getElementById('map-legend-panel');
    var legendBody = document.getElementById('legend-body');
    var btnLegend = document.getElementById('btn-toggle-legend');
    var btnCloseLegend = document.getElementById('btn-close-legend');

    var legendSections = [
        {
            title: 'Titik Lokasi / POI',
            items: [
                { icon: 'legend/data_petaPoint_27_BalaiDesa0.png', label: 'Balai Desa' },
                { icon: 'legend/data_petaPoint_27_Masjid1.png', label: 'Masjid' },
                { icon: 'legend/data_petaPoint_27_Mushola11.png', label: 'Mushola' },
                { icon: 'legend/data_petaPoint_27_Puskesmas4.png', label: 'Puskesmas' },
                { icon: 'legend/data_petaPoint_27_SDN1Karangtengah5.png', label: 'SD / Sekolah' },
                { icon: 'legend/data_petaPoint_27_SMP8Kemangkon6.png', label: 'SMP 8 Kemangkon' },
                { icon: 'legend/data_petaPoint_27_RumahSaya10.png', label: 'Rumah / RT / RW' },
                { icon: 'legend/data_petaPoint_27_Toko7.png', label: 'Toko / Konter' },
                { icon: 'legend/data_petaPoint_27_WarungMakan23.png', label: 'Warung Makan' },
                { icon: 'legend/data_petaPoint_27_Lapangan20.png', label: 'Lapangan' },
                { icon: 'legend/data_petaPoint_27_Selipanpadi22.png', label: 'Selipan Padi' },
                { icon: 'legend/data_petaPoint_27_Pemakaman3.png', label: 'Pemakaman' }
            ]
        },
        {
            title: 'Jalan & Perairan',
            items: [
                { icon: 'legend/data_petaNJ_26_JLUtamaKarangtengah3.png', label: 'Jl. Utama' },
                { icon: 'legend/data_petaNJ_26_JLBalaiDesa0.png', label: 'Jl. Balai Desa' },
                { icon: 'legend/data_petaNJ_26_JLsetapak1.png', label: 'Jl. Setapak' },
                { icon: 'legend/data_petaNJ_26_JLSetapakKecepit2.png', label: 'Jl. Kecepit' },
                { icon: 'legend/data_petaJalanRT_24_0.png', label: 'Jalan RT' },
                { icon: 'legend/data_petaNJ_26_sungai4.png', label: 'Sungai' }
            ]
        },
        {
            title: 'Area & Administrasi',
            items: [
                { icon: 'legend/data_petaPolygon_23_RW014.png', label: 'Area RW' },
                { icon: 'legend/data_petaPolygon_23_sawah14.png', label: 'Sawah' },
                { icon: 'legend/data_petaPolygon_23_LapKarangtengah1.png', label: 'Lapangan' },
                { icon: 'legend/data_petaPolygon_23_Makam2.png', label: 'Makam' },
                { icon: 'legend/data_petaADMINISTRASIDESA_AR_25K_1.png', label: 'Batas Desa' },
                { icon: 'legend/data_petabatas_kecamatan_kemangkon_3.png', label: 'Batas Kec.' }
            ]
        }
    ];

    if (legendBody) {
        legendBody.innerHTML = legendSections.map(function (sec) {
            var itemsHtml = sec.items.map(function (it) {
                return '<div class="legend-item">' +
                    '<img src="' + it.icon + '" alt="' + it.label + '">' +
                    '<span title="' + it.label + '">' + it.label + '</span>' +
                    '</div>';
            }).join('');
            return '<div class="legend-section">' +
                '<h3 class="legend-section-title">' + sec.title + '</h3>' +
                '<div class="legend-grid">' + itemsHtml + '</div>' +
                '</div>';
        }).join('') +
        '<div class="legend-note">Detail jalan dan titik lokasi tampil otomatis pada tingkat zoom dekat (zoom 10&ndash;18).</div>';
    }

    function setLegendOpen(open) {
        if (!legendPanel || !btnLegend) {
            return;
        }
        legendPanel.classList.toggle('is-open', open);
        legendPanel.setAttribute('aria-hidden', open ? 'false' : 'true');
        btnLegend.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    if (btnLegend) {
        btnLegend.addEventListener('click', function () {
            var isOpen = legendPanel && legendPanel.classList.contains('is-open');
            setLegendOpen(!isOpen);
        });
    }

    if (btnCloseLegend) {
        btnCloseLegend.addEventListener('click', function () {
            setLegendOpen(false);
        });
    }

    if (legendPanel) {
        L.DomEvent.disableClickPropagation(legendPanel);
        L.DomEvent.disableScrollPropagation(legendPanel);
    }

    map.invalidateSize();
})();
