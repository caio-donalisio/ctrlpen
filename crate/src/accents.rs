//! Accented letters for the single-stroke fonts, which only carry ASCII glyphs.
//!
//! A character becomes a base glyph the font has, plus an optional mark drawn from a few strokes.
//! Marks use the fonts' own units (y down): capitals span y 1..22, small letters start at y 8, and
//! the baseline is y 22. A mark never changes the advance, so accents don't shift the text.

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mark {
    Acute,
    Grave,
    Circumflex,
    Tilde,
    Diaeresis,
    Ring,
    Cedilla,
}

/// Top of the small letters. A stroke entirely above it in `i` or `j` is the dot.
const X_HEIGHT_TOP: f32 = 8.0;
/// Raises a mark from above a small letter to above a capital.
const CAPITAL_LIFT: f32 = 7.0;

/// Split a character into a glyph the fonts have and its mark. None = we can't draw it.
pub fn decompose(c: char) -> Option<(char, Option<Mark>)> {
    use Mark::*;
    if (' '..='~').contains(&c) {
        return Some((c, None));
    }
    // Stand-ins: close enough to read, with no glyph of their own.
    let plain = match c {
        '\u{2018}' | '\u{2019}' => Some('\''),
        '\u{201C}' | '\u{201D}' => Some('"'),
        '\u{2013}' | '\u{2014}' => Some('-'),
        '\u{00A0}' => Some(' '),
        '\u{2022}' => Some('*'),
        'º' => Some('o'),
        'ª' => Some('a'),
        _ => None,
    };
    if let Some(base) = plain {
        return Some((base, None));
    }
    const TABLE: [(Mark, &str, &str); 7] = [
        (Acute, "áéíóúÁÉÍÓÚ", "aeiouAEIOU"),
        (Grave, "àèìòùÀÈÌÒÙ", "aeiouAEIOU"),
        (Circumflex, "âêîôûÂÊÎÔÛ", "aeiouAEIOU"),
        (Tilde, "ãõñÃÕÑ", "aonAON"),
        (Diaeresis, "äëïöüÿÄËÏÖÜŸ", "aeiouyAEIOUY"),
        (Ring, "åÅ°", "aA "),
        (Cedilla, "çÇ", "cC"),
    ];
    TABLE.iter().find_map(|&(mark, from, to)| {
        let i = from.chars().position(|x| x == c)?;
        Some((to.chars().nth(i)?, Some(mark)))
    })
}

/// The mark's strokes over (or under) `base`, whose glyph is `advance` wide.
pub fn mark_strokes(mark: Mark, base: char, advance: f32) -> Vec<Vec<(f32, f32)>> {
    let shape: &[&[(f32, f32)]] = match mark {
        Mark::Acute => &[&[(-1.5, 6.0), (2.5, 1.0)]],
        Mark::Grave => &[&[(-2.5, 1.0), (1.5, 6.0)]],
        Mark::Circumflex => &[&[(-4.0, 5.5), (0.0, 1.5), (4.0, 5.5)]],
        Mark::Tilde => &[&[
            (-5.0, 5.0),
            (-4.0, 3.2),
            (-2.5, 2.5),
            (-1.0, 3.0),
            (1.0, 4.5),
            (2.5, 5.0),
            (4.0, 4.3),
            (5.0, 2.5),
        ]],
        Mark::Diaeresis => &[&[(-3.5, 3.0), (-3.5, 4.5)], &[(3.5, 3.0), (3.5, 4.5)]],
        Mark::Ring => &[&[
            (0.0, 1.0),
            (1.8, 1.7),
            (2.5, 3.5),
            (1.8, 5.3),
            (0.0, 6.0),
            (-1.8, 5.3),
            (-2.5, 3.5),
            (-1.8, 1.7),
            (0.0, 1.0),
        ]],
        Mark::Cedilla => &[&[
            (0.5, 22.0),
            (0.0, 24.0),
            (2.0, 24.8),
            (2.4, 26.2),
            (1.2, 27.6),
            (-1.5, 27.8),
        ]],
    };
    let lift = if base.is_ascii_uppercase() && mark != Mark::Cedilla {
        CAPITAL_LIFT
    } else {
        0.0
    };
    let cx = advance / 2.0;
    shape
        .iter()
        .map(|s| s.iter().map(|&(x, y)| (cx + x, y - lift)).collect())
        .collect()
}

/// Whether `stroke` of `base` is the dot that a mark above the letter replaces.
pub fn is_replaced_dot(base: char, mark: Option<Mark>, stroke: &[(f32, f32)]) -> bool {
    matches!(base, 'i' | 'j')
        && mark.is_some_and(|m| m != Mark::Cedilla)
        && stroke.iter().all(|&(_, y)| y < X_HEIGHT_TOP)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decomposes_portuguese() {
        assert_eq!(decompose('ã'), Some(('a', Some(Mark::Tilde))));
        assert_eq!(decompose('Ç'), Some(('C', Some(Mark::Cedilla))));
        assert_eq!(decompose('\u{201C}'), Some(('"', None)));
        assert_eq!(decompose('\u{2013}'), Some(('-', None)));
        assert_eq!(decompose('漢'), None);
    }

    #[test]
    fn supported_list_matches() {
        // The print helper reports characters missing from this list, so the two must agree.
        let list = include_str!("../../print-helper/src/pen_printer/supported_chars.txt");
        for c in list.trim_end_matches('\n').chars() {
            assert!(decompose(c).is_some(), "{c}");
        }
    }
}
