export interface SettingsPartDefinition {
  /** The custom panel of the settings pages that draws it; none for a screen outside them. */
  panel?: string;
  name: string;
}

/** What the deployment's `settingsLevels.parts` can file apart from what holds it: a field
    of a custom panel, or of a screen outside the settings pages, that is no setting. Each
    is named after its holder, and shows with it until the deployment gives it a level. */
export const settingsParts = {
  'profile.pronouns': { panel: 'profile', name: 'settings.pronouns' },
  'profile.timezone': { panel: 'profile', name: 'settings.timezone' },
  'profile.biography': { panel: 'profile', name: 'settings.biography' },
  'profile.banner': { panel: 'profile', name: 'settings.banner' },
  'profile.other-fields': { panel: 'profile', name: 'settings.otherProfileFields' },
  'profile.space-pronouns': { panel: 'profile', name: 'settings.pronouns' },
  'personas.pronouns': { panel: 'personas', name: 'personas.pronouns' },
  'personas.import-pronouns': { panel: 'personas', name: 'personas.importPronouns' },
  'setup.pronouns': { name: 'settings.pronouns' },
  'room-cosmetics.pronouns': { name: 'room.cosmeticsPronouns' },
} as const satisfies Record<string, SettingsPartDefinition>;

export type SettingsPart = keyof typeof settingsParts;
