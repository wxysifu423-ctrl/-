export interface CharacterDef {
  id: string;
  name: string;
  avatar: string; // data URL
  color: string; // hex color
}

export interface MapToken {
  id: string; // unique token instance id
  characterId: string; // reference to CharacterDef
  col: number;
  row: number;
}

export interface MapEntry {
  id: string;
  name: string;
  image: string; // data URL of the map image
  gridCols: number;
  gridVisible: boolean;
  tokens: MapToken[];
}
