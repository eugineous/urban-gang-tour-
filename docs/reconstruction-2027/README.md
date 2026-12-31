# Urban Gang Tour 2027 reconstruction

**Decision record and launch criteria.** [Public route inventory](routes.md) · [Delivery register](delivery.md)

The latest owner direction retires general news. It supersedes the earlier newsroom growth strategy. Preserve the public's orders, tickets, accounts, points, permissions and private editorial records. Baseline for code comparison is main at 98b4f98524a3eec287bad3192e0129bdf4c3dba8. Reconcile that revision with the actual production Worker before release. The goal text was verified. The A5 print reference was reviewed in the 31 December delivery checkpoint. See the [recovery guide](recovery.md) for database checks. Public copy below is a proposal.

## The promise

> We produce live shows across Kenya, from a student’s first performance to a brand’s campus launch.

Draft Kiswahili for local review — Tunaandaa maonesho ya moja kwa moja kote Kenya, kuanzia onesho la kwanza la mwanafunzi jukwaani hadi uzinduzi wa bidhaa chuoni.

Let someone hear that promise once, see the work and decide whether to attend, find a memory or make an enquiry. A principal should be able to forward a single programme brief. A producer should be able to see who handled the stage and filming. A fan coming from Instagram should land on the exact event or photo they tapped.

## Findings and design decisions

Public Home text included a latest stories loader. Events and the past filter both returned an unavailable message. Shop repeated its introduction and loading message. Contact led to a quote process. Gallery opened with films and reels. These observations warrant a browser trace and data checks. They cannot establish a database failure, deleted events or final rendered appearance.

| Surface | What the reference does | Decision and test |
|---|---|---|
| Home | [Lollapalooza](https://www.lollapalooza.com/) shifts attention to seasonal merch. [Coachella](https://www.coachella.com/) shows dates and gives lineup and resale their own links. | One timely action reduces the first decision. Use the next verified event, otherwise open the gallery. Can a new visitor identify the offer and find a real date in ten seconds? |
| Company | [Nixtio](https://nixtio.com/) pairs a capability statement with company facts and work. | Place permission-cleared work immediately after the opening. Ask a buyer what the team actually supplied. No invented audience totals. |
| Events | [Blankets & Wine](https://www.blanketsandwine.com/) puts date and country alongside tickets. [Little Events](https://little.africa/events) groups listings by interest. | Show date, town, price and sale state before a tap. Only show relevant filters. A cancelled event must never resemble a sale. |
| Flagship sales | [Tomorrowland Belgium](https://belgium.tomorrowland.com/en/) separates pre-registration from ticket sales and gives each sales window its own time. [The festival calendar](https://www.tomorrowland.com/) pairs a place and date with separate information and ticket links. | An interest form must explain whether a seat is reserved. Only show an approved on-sale date with its time zone. Verify an interest submission never creates an order or a ticket. |
| Finding a stop | [Red Bull Kenya events](https://www.redbull.com/ke-en/events) on a 390-pixel viewport showed event state, date, place and discipline with an interest filter and grouped tours. | Group dates by programme, then let visitors filter by town and interest in the same list. Test past, cancelled and on-sale dates together. A cancelled stop must never show a purchase action. |
| Photos | [Boiler Room](https://boilerroom.tv/) pairs event discovery with an archive. [Music for Youth](https://www.mfy.org.uk/) centres young performers. | Let someone recognise their school or venue before choosing a format. Test return from the fifth album without losing position. |
| Schools | [Baraka Opera Kenya](https://www.barakaoperakenya.com/school-concert-tours) explains how concerts reach young people in their schools. [Pace Setters](https://pacesetterent.com) names high school and campus formats. | Put student participation, teacher control and the run of show together. Can a teacher explain supervision and how to opt out of photography? |
| Campus and brands | [NACA](https://www.naca.org/) connects campus organisers and performers. [A Kenyan campus activation report](https://pressurepointmedia.co.ke/fanta-brings-skiziautamu-to-kenyatta-university-with-collo-blue-rap-battles-and-dance-showdowns) describes concrete dance and rap activities. | Use project credits and actual activities. That third-party activation is a reference only. Distinguish a venue, subcontract and direct client. |
| Participation | [Insyder history](https://nyongesasande.com/the-insyder-magazine-and-the-rise-of-kenyas-youth-pop-culture-revolution) describes Kenyan teen culture and Chaguo La Teeniez. | Test opt-in student showcases with staff oversight. Avoid public voting on minors, public rosters and pressure to share. |
| Shop and buying | [MOOKH](https://mookh.com/) explicitly allows guest purchases and separates seller login. [Ticketmaster Help](https://help.ticketmaster.com/) gives support a dedicated destination. | Let people pay without an account. Show ticket recovery at purchase and in the mobile menu. Verify that a returning guest can recover a ticket. |
| Contact and operations | [Eventbrite](https://www.eventbrite.com/organizer/overview/) gives organisers a separate workspace. | Show three direct contact channels in one tap. Keep logistics and assignment in staff tools. Test one enquiry from submission through acknowledgement and assignment. |

These are hypotheses grounded in public content. No competitor conversion figures or mobile gestures have been measured. Verify motion and layout separately. The similarly named overseas Bitch Please event could not be confirmed as the intended reference.

## Six public destinations

1. **Home.** White header, official small logo and a short locally hosted reel with a still available immediately. One line of copy and one action. Put the next confirmed show or a recent recap alongside verified past work near the top. Follow with Gallery, a concise production offer, featured stock and Contact. Omit empty sections. Only include first-party recaps where they relate to the work.
2. **Events.** One scrollable list, next dates first and past dates below. Skip the upcoming heading if empty. Keep filters in the URL. Include accessibility, age, transport, entry, organiser, refunds and support on the relevant event. Separate unavailable inventory from sold out.
3. **Gallery.** Photos and films in one feed. Search school, venue and year. Link to an approved album or image directly. Swipe, close, return and share without losing place. Include a visible image removal route.
4. **Shop.** Search, category, size and stock. Two products across on phones where readable. Open a specific variation and keep its photo through checkout.
5. **About.** Hosts Eugine Micah and Lucy Ogunde, team, values, schools, campus, festivals and brand work. Show who supplied coordination, MCs, hype crew, dancers, production and coverage on each verified project. Give schools a shareable brief and organisations a direct contact.
6. **Contact.** Call, WhatsApp or email without choosing a service. An optional short message requires only a reply channel and message. A school enrolment or project brief can supply additional details voluntarily.

Desktop uses the same destinations. Mobile tabs run Events, Gallery, Home, Shop, Contact. About stays visible in the header or first menu level. Keep tickets, tracking, account and cart one step away. Use a single footer for contact, help, policies and official social links. Existing checkout, legal, recovery, organiser and staff paths stay reachable. Avoid a second discovery hub.

## Visual and editorial rules

Use the supplied logo and approved favicon from a verified source, including installed icons. White canvas, magenta actions, restrained violet and amber accents. Make real people and local footage the focus. Use arrows for destination links, visible focus, light image movement on hover or touch and reduced-motion equivalents. Keep text readable before JavaScript. Give muted inline autoplay a poster and a discreet control. Respect data saving and playback restrictions. Never block a purchase with a popup.

Publish only evidence with a source, role, date, permission and reviewer. The existing school price, names and logos need confirmation. A prospective school is a lead. Never announce it as a stop. No unsupported endorsement, promises of safety or claims that tracking proves revenue.
