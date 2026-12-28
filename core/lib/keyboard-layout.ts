const LATIN = "`qwertyuiop[]asdfghjkl;'zxcvbnm,."
const LAYOUTS = {
  belarusian: "ёйцукенгшўзх'фывапролджэячсмітьбю",
  greek: "`;ςερτυθιοπ[]ασδφγηξκλ\u{301}'ζχψωβνμ,.",
  hebrew: ";/'קראטוןםפ][שדגכעיחלךף,זסבהנמצתץ",
  russian: 'ёйцукенгшщзхъфывапролджэячсмитьбю',
  ukrainian: "'йцукенгшщзхїфівапролджєячсмитьбю"
}

/**
 * Palette searches by all of them, because users forget to switch the layout.
 */
export function getLayoutVariants(text: string): string[] {
  let letters = text.match(/\p{L}/gu) ?? []
  let changed = Object.values(LAYOUTS)
    .flatMap(layout => [
      [layout, LATIN],
      [LATIN, layout]
    ])
    .filter(([from]) => letters.every(letter => from!.includes(letter)))
    .map(([from, to]) => text.replace(/./gu, i => to![from!.indexOf(i)] ?? i))
    // Hebrew has `/` on Q and Greek has `;`, which would find wrong titles
    .filter(i => /\p{L}/u.test(i))
  return [...new Set([text, ...changed])]
}
