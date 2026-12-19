// Every text of the page: [English, Қазақша, Русский].

/** Why petition.mjs does not count a signature. */
export const REASONS = {
  "the signature is not by the holder of the name": [
    "The signature was not made by the holder of this name.",
    "Қолтаңбаны атаудың иесі қоймаған.",
    "Подпись поставил не владелец имени.",
  ],
  "nobody held this name then": [
    "Nobody held this name at that moment.",
    "Ол кезде бұл атаудың иесі болмаған.",
    "В тот момент у имени не было владельца.",
  ],
  "sent too late": [
    "It arrived too long after it was signed.",
    "Қол қойылғаннан кейін тым кеш жеткен.",
    "Пришла слишком поздно после подписания.",
  ],
  "signed in the future": [
    "It names a block that does not exist yet.",
    "Әлі жоқ блок көрсетілген.",
    "В ней указан блок, которого ещё нет.",
  ],
  "signed while the petition was not open": [
    "The petition was not open then.",
    "Ол кезде петиция ашық болмаған.",
    "Петиция тогда не была открыта.",
  ],
  "this name has already signed": [
    "This name has already signed.",
    "Бұл атау бұрын қол қойған.",
    "Это имя уже подписало.",
  ],
  malformed: ["The signature is damaged.", "Қолтаңба бүлінген.", "Подпись повреждена."],
  "sent before the height it names": [
    "It reached the chain before the block it names.",
    "Ол көрсетілген блоктан бұрын жеткен.",
    "Пришла раньше блока, который в ней указан.",
  ],
  "the name registry has not reached this height yet": [
    "The name registry has not reached this block yet. Check again later.",
    "Атаулар тізілімі бұл блокқа әлі жетпеді. Кейінірек қайта тексеріңіз.",
    "Реестр имён ещё не дошёл до этого блока. Проверьте позже.",
  ],
};

export const TEXTS = {
  lab: ["Try the offline signing lab", "Қол қоюды офлайн сынау", "Проверить подпись офлайн"],
  "lab-note": [
    "Alice created a petition. Bob signed it. Try changing the data and compare the verified results. No network or funds required.",
    "Алиса петиция құрды, Боб қол қойды. Деректерді өзгертіп, нәтижелерді салыстырыңыз. Интернет пен қаражат қажет емес.",
    "Алиса создала петицию, Боб подписал. Измените данные и сравните результаты. Сеть и средства не нужны.",
  ],
  original: ["Original", "Түпнұсқа", "Оригинал"],
  behind: ["Registry lag", "Тізілім кешікті", "Реестр отстаёт"],
  repeat: ["Repeat signature", "Қолтаңбаны қайталау", "Повтор подписи"],
  alter: ["Edit petition", "Мәтінді өзгерту", "Подмена текста"],
  simulation: [
    "Offline simulation · synthetic names and delivery",
    "Офлайн сынақ · жасанды атаулар мен жеткізу",
    "Офлайн-симуляция · вымышленные имена и доставка",
  ],
  "author-pending": [
    "waiting for the opening block · signing blocked",
    "ашылу блогын күтуде · қол қою тоқтатылды",
    "ожидается блок открытия · подписание недоступно",
  ],
  "no-total": [
    "No verified total: author not confirmed.",
    "Автор расталмады, нәтиже жоқ.",
    "Итога нет: автор не подтверждён.",
  ],
  proof: [
    "Checks signatures and name ownership only. This file cannot prove payment delivery or that every signature was published.",
    "Тек қолтаңба мен атау иесі тексеріледі. Файл төлемнің жеткізілуін немесе тізімнің толықтығын дәлелдемейді.",
    "Проверены только подписи и владение именами. Файл не доказывает доставку платежей и полноту публикации.",
  ],
  source: [
    "Registry: light.zcash.me · indexed to block {tip}",
    "Тізілім: light.zcash.me · индекстелген блок: {tip}",
    "Реестр: light.zcash.me · проиндексирован блок {tip}",
  ],
  "e-limit": [
    "Limit: 2 MB and 5,000 signatures.",
    "Шектеу: 2 МБ және 5000 қолтаңба.",
    "Ограничение: 2 МБ и 5000 подписей.",
  ],
  headline: ["Check a petition", "Петицияны тексеру", "Проверить петицию"],
  intro: [
    "Open a petition signed by holders of Zcash names. This page checks every signature itself and asks the public registry who held each name at that moment. The file stays on your device.",
    "Zcash атауларының иелері қол қойған петицияны ашыңыз. Бет әр қолтаңбаны өзі тексереді және сол сәтте атаудың иесі кім болғанын ашық тізілімнен сұрайды. Файл құрылғыңызда қалады.",
    "Откройте петицию, которую подписали владельцы имён Zcash. Страница сама проверит каждую подпись и спросит открытый реестр, кто владел именем в тот момент. Файл останется на вашем устройстве.",
  ],
  open: ["Open a file", "Файл ашу", "Открыть файл"],
  real: ["Show a real one from testnet", "Testnet-тегі нағыз петиция", "Настоящая петиция из testnet"],
  "made-up": ["Show a made-up one with forgeries", "Жалған қолтаңбалары бар мысал", "Придуманная, с подделками"],
  checking: ["Checking…", "Тексерілуде…", "Проверяю…"],
  "by-registry": [
    "Checked against the public registry.",
    "Ашық тізілім бойынша тексерілді.",
    "Проверено по открытому реестру.",
  ],
  "by-sample": [
    "The names here are made up, and so is their registry.",
    "Мұндағы атаулар да, олардың тізілімі де ойдан шығарылған.",
    "Имена здесь выдуманы, и реестр тоже.",
  ],
  "e-file": ["This is not a petition file.", "Бұл петиция файлы емес.", "Это не файл петиции."],
  "e-registry": [
    "The registry did not answer. Try again in a moment.",
    "Тізілім жауап бермеді. Біраздан кейін қайталап көріңіз.",
    "Реестр не ответил. Попробуйте чуть позже.",
  ],
  "e-page": [
    "The page did not load completely. Reload it.",
    "Бет толық жүктелмеді. Қайта жүктеңіз.",
    "Страница загрузилась не полностью. Обновите её.",
  ],
  author: ["Written by", "Авторы:", "Автор:"],
  "author-good": [
    "confirmed by that name's signature",
    "осы атаудың қолтаңбасымен расталды",
    "подтверждено подписью этого имени",
  ],
  "author-bad": [
    "not confirmed: anyone could have put this name here",
    "расталмаған: бұл атауды кез келген адам жаза алған",
    "не подтверждено: это имя мог вписать кто угодно",
  ],
  period: [
    "Signatures count from block {from} to {to}.",
    "{from}-блоктан {to}-блокқа дейінгі қолтаңбалар есептеледі.",
    "Считаются подписи с блока {from} по {to}.",
  ],
  valid: ["Valid signatures:", "Дұрыс қолтаңбалар:", "Верных подписей:"],
  name: ["Name", "Атау", "Имя"],
  block: ["Signed at block", "Қол қойылған блок", "Блок подписи"],
  address: ["Address behind the name", "Атаудың мекенжайы", "Адрес этого имени"],
  arrived: ["Arrived in block", "Келген блогы", "Блок прихода"],
  "arrived-note": [
    "The block a signature arrived in is reported by the petition's author, who received it in an encrypted memo. Nobody else can read that memo, so no page can check it; this one checks that the reported block is within 100 blocks of the signature. A dash means the file does not say.",
    "Қолтаңба келген блокты петиция авторы хабарлайды: ол қолтаңбаны шифрланған мемомен алды. Бұл мемоны басқа ешкім оқи алмайды, сондықтан ешбір бет оны тексере алмайды; бұл бет хабарланған блоктың қолтаңбадан кейінгі 100 блок ішінде екенін тексереді. Сызықша файлда бұл көрсетілмегенін білдіреді.",
    "Блок прихода подписи сообщает автор петиции: подпись пришла ему в зашифрованном мемо. Это мемо не может прочитать никто другой, поэтому ни одна страница его не проверит; эта проверяет, что указанный блок не позже 100 блоков после подписи. Прочерк значит, что в файле его нет.",
  ],
  pending: ["Waiting for the name registry", "Атаулар тізілімін күтуде", "Ждут реестр имён"],
  "pending-note": [
    "The registry has indexed up to block {tip}. Who held a name at a later block is not known yet, so these signatures are neither counted nor refused. Check again later.",
    "Тізілім {tip}-блокқа дейін жетті. Кейінгі блокта атаудың иесі кім болғаны әзірге белгісіз, сондықтан бұл қолтаңбалар есептелген де, қабылданбай қалған да жоқ. Кейінірек қайта тексеріңіз.",
    "Реестр дошёл до блока {tip}. Кто владел именем позже, пока неизвестно, поэтому эти подписи не засчитаны и не отвергнуты. Проверьте позже.",
  ],
  refused: ["Not counted", "Есепке алынбады", "Не засчитаны"],
  once: [
    "One name counts once. A name does not prove a unique person: one person can hold several.",
    "Бір атау бір рет саналады. Атау бөлек адамды дәлелдемейді: бір адамда бірнеше атау болуы мүмкін.",
    "Одно имя считается один раз. Имя не доказывает, что это отдельный человек: у одного их может быть несколько.",
  ],
  id: ["Petition ID", "Петиция нөмірі", "Номер петиции"],
};
