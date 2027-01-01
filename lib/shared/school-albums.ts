// Reviewed public school-album identities already present in data/gallery-collections.ts.
// Explicitly curated; never inferred from an upload's caption/category or folder name.
// New school albums require a matching verified collection and registry review.
export const SCHOOL_ALBUMS=[
 {slug:'school-koinange',label:'Senior Chief Koinange Girls'},
 {slug:'school-loreto',label:'Loreto Kiambu Girls'},
 {slug:'school-gituamba',label:'Gituamba Girls'},
 {slug:'school-lari',label:'Lari Boys High School'},
 {slug:'school-maimahiu-boys',label:'Mai Mahiu Boys'},
 {slug:'school-maimahiu-girls',label:'Mai Mahiu Girls'},
 {slug:'school-ngeya-girls',label:'Ngeya Girls'},
 {slug:'school-st-augustine',label:'St Augustine'},
] as const;
export const validSchoolAlbum=(slug:unknown):slug is typeof SCHOOL_ALBUMS[number]['slug']=>typeof slug==='string'&&SCHOOL_ALBUMS.some(a=>a.slug===slug);
