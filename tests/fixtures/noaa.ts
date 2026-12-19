// Representative records captured from the public NOAA AWC map service on 2026-12-19.

export const internationalFeature = {
    type: 'Feature',
    id: 1,
    geometry: {
        type: 'Polygon',
        coordinates: [
            [
                [-77.783, 0],
                [-77.833, -0.05],
                [-77.65, -0.1],
                [-77.65, -0.083],
                [-77.783, 0],
            ],
        ],
    },
    properties: {
        objectid: 1,
        icaoid: 'SEQU',
        firid: 'SEFG',
        firname: 'SEFG GUAYAQUIL',
        seriesid: 'A2',
        hazard: 'VA',
        qualifier: 'ERUPTION MT REVENTADOR',
        validtimef: '2026/12/19 07:50:00+00',
        validtimet: '2026/12/19 13:50:00+00',
        base: '0',
        top: '14000',
        dir: 'NW',
        spd: '5',
        chng: ' ',
        rawsigmet:
            'WVEQ31 SEQU 190750\nSEFG SIGMET A2 VALID 190750/191350 SEGU-\nSEFG GUAYAQUIL FIR VA ERUPTION MT REVENTADOR PSN S0004 W07739\nVA CLD OBS AT 0700Z WI N0000 W07747 - S0005 W07739 - S0006 W07739 -\nS0003 W07750 - N0000 W07747 SFC/FL140 MOV NW 5KT\nFCST AT 1300Z',
        idp_ingestdate: 1797688071000,
    },
};

export const conusFeature = {
    type: 'Feature',
    id: 1,
    geometry: {
        type: 'Polygon',
        coordinates: [
            [
                [-109.158, 44.883],
                [-108.98, 42.574],
                [-105.066, 38.288],
                [-103.787, 40.345],
                [-107.06, 44.84],
                [-109.158, 44.883],
            ],
        ],
    },
    properties: {
        objectid: 1,
        raw_text:
            'WSUS05 KKCI 191032\nSLCY WS 191032\nSIGMET YANKEE 7 VALID UNTIL 191432\nMT WY CO\nOCNL SEV TURB BTN FL350 AND FL430.',
        valid_time_from: 1797676320000,
        valid_time_to: 1797690720000,
        lon_lat_points: '-109.158,44.883;-107.06,44.84;-103.787,40.345',
        min_ft_msl: 35000,
        max_ft_msl: 43000,
        movement_dir_degrees: null,
        movement_speed_kt: null,
        hazard: 'TURB',
        severity: 'SEV',
        airsigmet_type: 'SIGMET',
        idp_ingestdate: 1797688363000,
    },
};

export function makeInternationalFeature(index: number) {
    return {
        type: 'Feature',
        geometry: internationalFeature.geometry,
        properties: {
            ...internationalFeature.properties,
            objectid: 10_000 + index,
            seriesid: `T${index}`,
            rawsigmet: `${internationalFeature.properties.rawsigmet}\nTEST ${index}`,
        },
    };
}
