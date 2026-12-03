/**
 * Breaking-detection watch-list: Kenyan and East African artists and public
 * personalities whose news readers expect first. A match raises a cluster's
 * entity weight; it never publishes anything by itself.
 *
 * STARTER LIST - the owner confirms and edits it (Release 5 owner input). It
 * lives here rather than in data/urban-news-topic-terms.json because both
 * readers of that file (lib/shared/urban-news-intake.ts and
 * scripts/news-intake-summary.py) treat every key as a news desk.
 */
export const BREAKING_WATCHLIST:readonly string[]=[
 // Kenya - music
 'Khaligraph Jones','Sauti Sol','Bien','Nyashinski','Otile Brown','Nadia Mukami','Akothee','Willy Paul','Bahati','Wahu',
 'Nameless','Jua Cali','Mejja','Femi One','Savara','Wakadinali','Nviiri the Storyteller','Bensoul','Fena Gitu','Sanaipei Tande',
 'Avril','Kaskazini','Ssaru','Trio Mio','Mbuzi Gang','Boutross',
 // Kenya - screen, comedy, creators, sport
 'Lupita Nyong’o','Eric Omondi','Terence Creative','Elsa Majimbo','Crazy Kennar','Churchill','Eliud Kipchoge','Faith Kipyegon',
 'Ferdinand Omanyala','Beatrice Chebet','Mary Moraa','Emmanuel Wanyonyi',
 // East Africa
 'Diamond Platnumz','Harmonize','Zuchu','Rayvanny','Ali Kiba','Nandy','Marioo','Jux','Mbosso','Lady Jaydee','Vanessa Mdee',
 'Eddy Kenzo','Sheebah','Azawi','Jose Chameleone','Bebe Cool','Spice Diana','Joshua Baraka',
 'The Ben','Meddy','Bruce Melodie','Kenny Sol','Butera Knowless',
];
