/** איך מפעילים קיצור בלי לחפש אותו: Siri או הקשה על גב הטלפון */
export function LaunchHelp() {
  return (
    <>
      <div class="sec"><span>איך מפעילים (אחרי שהוספת קיצור)</span></div>

      <details class="g card scd sx-how">
        <summary><b>בקול, עם Siri</b><small>אומרים את השם של הקיצור</small></summary>
        <ol>
          <li>פותחים את אפליקציית <b>קיצורים</b>.</li>
          <li>לחיצה ארוכה על הקיצור ← <b>שנה שם</b> (Rename).</li>
          <li>נותנים שם קצר שקל להגיד. אם Siri שלך באנגלית, שם באנגלית, למשל <b>Log meal</b>.</li>
          <li>מעכשיו אומרים <b>״Hey Siri, Log meal״</b>.</li>
        </ol>
      </details>

      <details class="g card scd sx-how">
        <summary><b>בהקשה על גב הטלפון</b><small>שתי הקשות, והקיצור נפתח</small></summary>
        <ol>
          <li>פותחים את <b>ההגדרות של האייפון</b> (לא של האפליקציה).</li>
          <li><b>נגישות</b> (Accessibility).</li>
          <li><b>מגע</b> (Touch).</li>
          <li>גוללים עד הסוף ← <b>הקשה על הגב</b> (Back Tap).</li>
          <li><b>הקשה כפולה</b> (Double Tap).</li>
          <li>גוללים למטה לאזור <b>קיצורים</b> ובוחרים את הקיצור שהוספת.</li>
        </ol>
        <div class="mu">זהו. שתי הקשות עם האצבע על גב הטלפון מפעילות אותו. עובד מאייפון 8 ומעלה. אפשר גם ״הקשה משולשת״ לקיצור שני.</div>
      </details>

      <div class="mu sx-tip">באייפון עם כפתור פעולה: הגדרות ← כפתור פעולה ← קיצור.</div>
    </>
  );
}
