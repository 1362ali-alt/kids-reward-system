import { useState } from 'react';

type Stage = 'early' | 'school' | 'teen';
const stages: Record<Stage, { label: string; ideas: string[] }> = {
  early: { label: 'سال‌های آغازین (۰ تا ۵ سال)', ideas: [
    'برای نوزاد و کودک خردسال، ارتباط گرم، پاسخ به نیازها، بازی و گفت‌وگو مهم‌تر از جدول کار است؛ توقع را با توان و شرایط کودک هماهنگ کنید.',
    'با همراهی بزرگسال، داستان کوتاه، مشاهدهٔ طبیعت یا بازی ساده انجام دهید؛ فعالیت را با علاقه و انرژی کودک تنظیم کنید.',
  ] },
  school: { label: 'سن دبستان (۶ تا ۱۱ سال)', ideas: [
    'یک پرسش علمی انتخاب کنید: «فکر می‌کنی چرا این اتفاق افتاد؟ چطور می‌توانیم بررسی کنیم؟» اشتباه را فرصتی برای یادگیری بدانید.',
    'برای تمرین مهربانی، با کودک دربارهٔ اثر یک رفتار بر دیگران گفت‌وگو کنید و در صورت نیاز با هم راه جبران پیدا کنید.',
  ] },
  teen: { label: 'نوجوانی (۱۲ سال به بالا)', ideas: [
    'دربارهٔ هدف، دلیل و حجم فعالیت با نوجوان توافق کنید؛ امکان بازنگری و بیان مخالفت محترمانه را فراهم کنید.',
    'دربارهٔ اعتبار منابع، حریم خصوصی و اثر انتخاب‌ها بر دیگران گفت‌وگوی دوطرفه و بدون قضاوت داشته باشید.',
  ] },
};

export default function ParentGuide() {
  const [stage, setStage] = useState<Stage>('school');
  return <details className="panel parenting-guide">
    <summary>راهنمای رشد، اخلاق و معنویت <span>پیشنهادهای اختیاری برای والدین</span></summary>
    <div className="guide-content">
      <p>این پیشنهادها نسخهٔ یکسان برای همه نیستند. سن، علاقه، توانایی، فرهنگ خانواده و نظر خود فرزند را در نظر بگیرید؛ در نگرانی‌های رشدی یا سلامت از متخصص کمک بگیرید.</p>
      <label>مرحلهٔ رشدی را انتخاب کنید <select value={stage} onChange={event => setStage(event.target.value as Stage)}>{Object.entries(stages).map(([value, option]) => <option key={value} value={value}>{option.label}</option>)}</select></label>
      <ul>{stages[stage].ideas.map(idea => <li key={idea}>{idea}</li>)}</ul>
      <h3>پیشنهادهای مشترک</h3>
      <ul><li>ابتدا گوش دهید و احساس کودک را جدی بگیرید. تشویق مشخص و صادقانه، وقت مشترک و توجه به تلاش را جایگزین مقایسه و تحقیر کنید.</li><li>ستاره‌ها اختیاری‌اند، نه معیار ارزش کودک. محبت، امنیت، خواب، غذا، بازی و استراحت را به امتیاز مشروط نکنید؛ رفتار، باور و پرسش کودک را رتبه‌بندی نکنید.</li><li>برای خانواده‌ای که مایل است، دربارهٔ رحمت، شکر، امانت‌داری، انصاف یا معنای یک آیه گفت‌وگو کنید؛ پرسش و تفاوت نظر را با احترام بپذیرید. این برنامه حکم دینی یا سنجش ایمان صادر نمی‌کند.</li><li>برای عادت دشوار، پاداش کوچک می‌تواند در برخی شرایط کمک کند؛ آن را با توافق، به‌صورت محدود و در کنار ارتباط و توضیح معنای کار به‌کار ببرید، نه با ترس یا اجبار.</li></ul>
      <p className="guide-sources">برای مطالعهٔ بیشتر: <a href="https://www.unicef.org/asia-pacific/place-for-parents/positive-parenting-ages-0-5" target="_blank" rel="noreferrer">یونیسف: سال‌های آغازین</a> · <a href="https://www.unicef.org/asia-pacific/place-for-parents/positive-parenting-tips-6-10" target="_blank" rel="noreferrer">یونیسف: سن دبستان</a> · <a href="https://selfdeterminationtheory.org/wp-content/uploads/2024/06/2024_WangWangEtAl_MetaEdu.pdf" target="_blank" rel="noreferrer">مرور پژوهش‌های حمایت از انگیزه، ۲۰۲۴</a></p>
    </div>
  </details>;
}
