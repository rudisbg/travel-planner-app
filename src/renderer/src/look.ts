// Which look and colours are on. theme.css holds the values, by the attributes that are set here.

export function wear(look: string, colour: string): void {
  Object.assign(document.documentElement.dataset, { look, colour })
}

/** The value of a variable in theme.css, for what isn't drawn with styles, such as the map. */
export const themed = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue('--' + name).trim()
