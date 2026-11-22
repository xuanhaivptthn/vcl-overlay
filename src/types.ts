export interface Pair {
    id: string,
    key: string
}

export interface TeamMember {
    id: number;
    username: string;
}

export interface TeamData {
    name: string;
    members: TeamMember[];
}

export type Modpool = {
    mod: string,
    icon: string,
    maps: number[]
}

export interface BeatmapStats {
    cs?: number;
    ar?: number;
    od?: number;
    bpm?: number;
    sr?: number;
    length?: number | string;
    hp?: number;
}

export interface BeatmapInfo {
    id: number;
    mod: string;
    icon: string;
    pick?: string;
    teamsize?: number;
    stats?: BeatmapStats;
    beatmap?: Beatmap;
}

export type MappoolMap = Record<string, BeatmapInfo | { info: BeatmapInfo }>;

export interface Data {
    main?: MappoolMap | Array<Record<string, BeatmapInfo> | ({ md5: string } & BeatmapInfo)>;
    extra?: MappoolMap | Array<Record<string, BeatmapInfo> | ({ md5: string } & BeatmapInfo)>;
    mappool?: Modpool[];
}

export type Beatmap = {
    id:                     number;
    checksum:               string;
    version:                string;
    owners:                 Owner[];
    beatmapset:             Beatmapset;
    beatmapset_id?:         number;
    difficulty_rating?:     number;
    mode?:                  string;
    status?:                string;
    total_length?:          number;
    user_id?:               number;
    accuracy?:              number;
    ar?:                    number;
    bpm?:                   number;
    convert?:               boolean;
    count_circles?:         number;
    count_sliders?:         number;
    count_spinners?:        number;
    cs?:                    number;
    deleted_at?:            null;
    drain?:                 number;
    hit_length?:            number;
    is_scoreable?:          boolean;
    last_updated?:          Date | string;
    mode_int?:              number;
    passcount?:             number;
    playcount?:             number;
    ranked?:                number;
    url?:                   string;
    current_user_playcount?: number;
    max_combo?:             number;
}

export type Beatmapset = {
    artist:              string;
    title:               string;
    covers:              Covers;
    artist_unicode?:     string;
    creator?:            string;
    id?:                 number;
    offset?:             number;
    preview_url?:        string;
    source?:             string;
    status?:             string;
    title_unicode?:      string;
    track_id?:           null;
    user_id?:            number;
    video?:              boolean;
    bpm?:                number;
    tags?:               string;
}

export type Covers = {
    slimcover:      string;
    cover?:         string;
    "cover@2x"?:    string;
    card?:          string;
    "card@2x"?:     string;
    list?:          string;
    "list@2x"?:     string;
    "slimcover@2x"?: string;
}

export type Owner = {
    username: string;
    id?:      number;
}
