# HIM — daily devotion together

A static web app for reading the Bible together, one day at a time. The schedule is the 2027 HIM Bible Reading Tracker Calendar. The look follows the calendar cover: pale blue, the lamb, and HE IS THE MESSAGE.

## Run locally

```bash
python3 -m http.server 8080
```

Then open http://127.0.0.1:8080/

Kakao login needs the Netlify functions. For that, run:

```bash
npx netlify-cli dev
```

Then open http://127.0.0.1:8888/

## Put it on Netlify

No build command. Publish directory `.`. Kakao login also needs these environment variables: `KAKAO_REST_KEY`, `KAKAO_CLIENT_SECRET`, and `SESSION_SECRET`. In the Kakao Developers app, turn on Kakao Login, allow the nickname and profile photo consent items, and add these redirect URIs:

- `https://him-2027.netlify.app/api/kakao/callback`
- `http://127.0.0.1:8888/api/kakao/callback`
- `http://localhost:8888/api/kakao/callback`

## How it works

1. The app opens on Kakao login. Kakao is the only login, and it is required. After login, first launch asks for language and translation, even if an earlier visit already saved those choices. The same phone stays signed in.
2. Home opens with [HIM] and HE IS THE MESSAGE, then today’s reading, this week’s progress as 1 / 4일 완료, and a Zoom button labeled 오늘 밤 10시 Zoom with (바로 참여하기). The 묵상 journal tab is archived for now. Personal reflections stay on the reading page, and Settings can still export them. The 순 tab opens with the heading 2027 순. It is for the small group: this week’s conversation questions, then 연속 읽기 ranked by who has the longest streak. The Info tab holds the Zoom-leader notice, Instagram, Linktree, KakaoTalk open chat with password him2027, Zoom, and contact 양유진 on KakaoTalk (yujin_y).
3. Open a day to read the chapters, mark it done, and leave one line. The reading page has Listen and CCM 틀기, which plays instrumental CCM while reading or listening. Saving a personal reflection shows the same confetti celebration as Adelpos. Personal reflections can be edited from the reading page. Clearing a reflection removes it. Settings can export every saved reflection as a text file.
4. The 통독 tab shows 2027 HIM, the Zoom button, overall progress as 완료 X / 194, month tabs, that month’s HIM theme, the 2027 HIM calendar screen, and the full reading list. Sections that are off stay in the code behind switches in `app.js`: `SHOW_JOURNAL`, `SHOW_WEEK_ROAD`, and `SHOW_MONTH_SECTION`. Sunday is for reading and sharing in the small group. Readings continue Monday through Wednesday. Saturday is the preview video, and Zoom is Monday through Wednesday at 10PM. The Info tab also links the official Reading Jesus video page.
5. Progress is saved on the device. After Kakao login on the first screen, readings, reflections, and the Kakao profile are also saved to that Kakao account, so another phone can continue. The same phone stays signed in. Settings shows the Kakao profile photo and name, and the name cannot be edited. The 순 streak board then shows the photos and names of people who signed in.

## Scripture

- Korean: 개역한글 (public domain)
- English: World English Bible (public domain)

Instrumental CCM on the reading page is from Jesse Quinn via Pixabay, used under the Pixabay Content License.

After you change app files and redeploy, bump `VERSION` in `sw.js` so phones pick up the update.
