'use client';
import {useEffect,useRef,useState,type ReactNode,type RefObject} from 'react';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import {checkoutJourneyMessages} from '@/ui/i18n/catalogues/checkoutJourney';
import {defineCatalogue} from '@/lib/i18n/messages';
import styles from './GuidedCheckout.module.css';

/** Screen 2 ("Details and pay") copy. Kept beside the component that owns the
 * screen; the shared commerce catalogues keep their existing contracts. */
export const checkoutPayMessages=defineCatalogue({
 en:{
  'cart.title':'Your Cart',
  'dateline.events':{one:'{count} event',other:'{count} events'},
  'dateline.tickets':{one:'{count} ticket',other:'{count} tickets'},
  'dateline.items':{one:'{count} item',other:'{count} items'},
  'stage.cart':'Cart','stage.pay':'Details and pay','stage.confirm':'Confirm','stage.done':' (done)',
  'pay.note':'No account needed. Nothing is charged until you approve the payment.',
  'hold.held':'Held {time}',
  'hold.announce':{one:'Your tickets are held for {count} more minute.',other:'Your tickets are held for {count} more minutes.'},
  'hold.expired':'Hold expired',
  'hold.expiredNote':'Your hold has ended, so these tickets are no longer reserved. You can still pay; availability is checked again first.',
  'tickets.wanted':'Tickets wanted','tickets.fewer':'One fewer ticket','tickets.more':'One more ticket',
  'tickets.limit':'Up to {count} per order','tickets.each':'per ticket',
  'email.tickets':'Email for your tickets (optional)',
  'phone.mpesa':'M-Pesa phone number','phone.label':'Phone number (optional)','phone.hint':'e.g. 0712 345 678',
  'phone.invalid':'Enter a Kenyan mobile number, like 0712 345 678.',
  'phone.required':'Enter the M-Pesa number that should receive the payment prompt.',
  'method.mpesa':'M-Pesa','method.mpesaNote':'Approve the payment prompt on your phone. Secured by Paystack.',
  'method.card':'Card','method.cardNote':'Visa or Mastercard. Secured by Paystack.',
  'cta.mpesa':'Continue to M-PESA on Paystack','cta.card':'Pay by Card',
  'cta.paystack':'Continue to Paystack to approve the exact total.',
  'total':'Total','total.inclusive':'This is the full amount you pay.',
  'save.details':'Save my details on this device','save.forget':'Forget my saved details',
  'error.insufficientStock':'Not enough tickets are left for this selection. Try fewer tickets.',
  'error.maxPerOrder':'You can buy up to {count} tickets per order.',
  'error.holdExpired':'Your ticket hold expired. Choose your tickets again.',
  'error.soldOut':'This ticket tier just sold out.',
  'error.limits':'That quantity is outside this tier’s limits.',
  'error.notSellable':'Tickets for this event are not on sale right now.',
  'error.changed':'This ticket option just changed. Reload the page and choose again.',
 },
 sw:{
  'cart.title':'Kikapu chako',
  'dateline.events':'Tukio {count}',
  'dateline.tickets':'Tiketi {count}',
  'dateline.items':'Bidhaa {count}',
  'stage.cart':'Kikapu','stage.pay':'Maelezo na malipo','stage.confirm':'Thibitisha','stage.done':' (imekamilika)',
  'pay.note':'Huhitaji akaunti. Hakuna kinachotozwa hadi uidhinishe malipo.',
  'hold.held':'Imeshikiliwa {time}',
  'hold.announce':'Tiketi zako zimeshikiliwa kwa dakika {count} zaidi.',
  'hold.expired':'Muda wa kushikilia umeisha',
  'hold.expiredNote':'Muda wa kushikilia umeisha, kwa hiyo tiketi hizi hazijahifadhiwa tena. Bado unaweza kulipa; upatikanaji utakaguliwa kwanza.',
  'tickets.wanted':'Tiketi unazotaka','tickets.fewer':'Punguza tiketi moja','tickets.more':'Ongeza tiketi moja',
  'tickets.limit':'Hadi {count} kwa kila oda','tickets.each':'kwa tiketi',
  'email.tickets':'Barua pepe ya tiketi zako (si lazima)',
  'phone.mpesa':'Nambari ya simu ya M-Pesa','phone.label':'Nambari ya simu (si lazima)','phone.hint':'mf. 0712 345 678',
  'phone.invalid':'Weka nambari ya simu ya Kenya, kama 0712 345 678.',
  'phone.required':'Weka nambari ya M-Pesa itakayopokea ombi la malipo.',
  'method.mpesa':'M-Pesa','method.mpesaNote':'Thibitisha ombi la malipo kwenye simu yako. Imelindwa na Paystack.',
  'method.card':'Kadi','method.cardNote':'Visa au Mastercard. Imelindwa na Paystack.',
  'cta.mpesa':'Endelea kwa M-PESA kwenye Paystack','cta.card':'Lipa kwa kadi',
  'cta.paystack':'Endelea kwenye Paystack kuidhinisha jumla kamili.',
  'total':'Jumla','total.inclusive':'Hiki ndicho kiasi kamili utakacholipa.',
  'save.details':'Hifadhi maelezo yangu kwenye kifaa hiki','save.forget':'Futa maelezo yangu yaliyohifadhiwa',
  'error.insufficientStock':'Hakuna tiketi za kutosha kwa chaguo hili. Jaribu tiketi chache.',
  'error.maxPerOrder':'Unaweza kununua hadi tiketi {count} kwa kila oda.',
  'error.holdExpired':'Muda wa kushikilia tiketi zako umeisha. Chagua tiketi tena.',
  'error.soldOut':'Aina hii ya tiketi imeisha sasa hivi.',
  'error.limits':'Idadi hiyo iko nje ya mipaka ya aina hii.',
  'error.notSellable':'Tiketi za tukio hili haziuzwi kwa sasa.',
  'error.changed':'Chaguo hili la tiketi limebadilika. Pakia ukurasa upya uchague tena.',
 },
 fr:{
  'cart.title':'Votre panier',
  'dateline.events':{one:'{count} événement',other:'{count} événements'},
  'dateline.tickets':{one:'{count} billet',other:'{count} billets'},
  'dateline.items':{one:'{count} article',other:'{count} articles'},
  'stage.cart':'Panier','stage.pay':'Coordonnées et paiement','stage.confirm':'Confirmation','stage.done':' (terminé)',
  'pay.note':'Aucun compte requis. Rien n’est débité avant que vous n’approuviez le paiement.',
  'hold.held':'Réservé {time}',
  'hold.announce':{one:'Vos billets sont réservés encore {count} minute.',other:'Vos billets sont réservés encore {count} minutes.'},
  'hold.expired':'Réservation expirée',
  'hold.expiredNote':'Votre réservation a expiré : ces billets ne sont plus garantis. Vous pouvez quand même payer ; la disponibilité est vérifiée d’abord.',
  'tickets.wanted':'Billets souhaités','tickets.fewer':'Un billet de moins','tickets.more':'Un billet de plus',
  'tickets.limit':'Jusqu’à {count} par commande','tickets.each':'par billet',
  'email.tickets':'E-mail pour vos billets (facultatif)',
  'phone.mpesa':'Numéro M-Pesa','phone.label':'Numéro de téléphone (facultatif)','phone.hint':'ex. 0712 345 678',
  'phone.invalid':'Saisissez un numéro mobile kényan, par ex. 0712 345 678.',
  'phone.required':'Saisissez le numéro M-Pesa qui recevra la demande de paiement.',
  'method.mpesa':'M-Pesa','method.mpesaNote':'Validez la demande de paiement sur votre téléphone. Sécurisé par Paystack.',
  'method.card':'Carte','method.cardNote':'Visa ou Mastercard. Sécurisé par Paystack.',
  'cta.mpesa':'Continuer vers M-PESA sur Paystack','cta.card':'Payer par carte',
  'cta.paystack':'Continuez vers Paystack pour valider le total exact.',
  'total':'Total','total.inclusive':'C’est le montant total que vous payez.',
  'save.details':'Enregistrer mes coordonnées sur cet appareil','save.forget':'Oublier mes coordonnées enregistrées',
  'error.insufficientStock':'Il ne reste pas assez de billets pour cette sélection. Essayez avec moins de billets.',
  'error.maxPerOrder':'Vous pouvez acheter jusqu’à {count} billets par commande.',
  'error.holdExpired':'Votre réservation a expiré. Choisissez à nouveau vos billets.',
  'error.soldOut':'Cette catégorie de billets vient d’être épuisée.',
  'error.limits':'Cette quantité sort des limites de cette catégorie.',
  'error.notSellable':'Les billets de cet événement ne sont pas en vente pour le moment.',
  'error.changed':'Cette option de billet vient de changer. Rechargez la page et choisissez à nouveau.',
 },
 'zh-Hans':{
  'cart.title':'您的购物车',
  'dateline.events':'{count} 场活动',
  'dateline.tickets':'{count} 张门票',
  'dateline.items':'{count} 件商品',
  'stage.cart':'购物车','stage.pay':'信息与付款','stage.confirm':'确认','stage.done':'（已完成）',
  'pay.note':'无需注册账户。在您确认付款前不会扣款。',
  'hold.held':'保留 {time}',
  'hold.announce':'您的门票还将保留 {count} 分钟。',
  'hold.expired':'保留已过期',
  'hold.expiredNote':'保留已结束，这些门票不再为您预留。您仍可付款，系统会先重新确认余票。',
  'tickets.wanted':'所需门票','tickets.fewer':'减少一张','tickets.more':'增加一张',
  'tickets.limit':'每单最多 {count} 张','tickets.each':'每张',
  'email.tickets':'接收门票的邮箱（选填）',
  'phone.mpesa':'M-Pesa 手机号码','phone.label':'手机号码（选填）','phone.hint':'例如 0712 345 678',
  'phone.invalid':'请输入肯尼亚手机号码，例如 0712 345 678。',
  'phone.required':'请输入接收付款提示的 M-Pesa 号码。',
  'method.mpesa':'M-Pesa','method.mpesaNote':'在手机上确认付款提示。由 Paystack 保障安全。',
  'method.card':'银行卡','method.cardNote':'Visa 或 Mastercard。由 Paystack 保障安全。',
  'cta.mpesa':'前往 Paystack 使用 M-PESA 付款','cta.card':'银行卡付款',
  'cta.paystack':'继续前往 Paystack 确认准确总额。',
  'total':'总计','total.inclusive':'这是您需支付的全部金额。',
  'save.details':'在此设备上保存我的信息','save.forget':'清除已保存的信息',
  'error.insufficientStock':'剩余门票不足，请减少数量。',
  'error.maxPerOrder':'每单最多可购买 {count} 张门票。',
  'error.holdExpired':'门票保留已过期，请重新选择。',
  'error.soldOut':'该票种刚刚售罄。',
  'error.limits':'该数量超出此票种的限制。',
  'error.notSellable':'该活动门票目前未开售。',
  'error.changed':'该票种刚刚有变动，请刷新页面后重新选择。',
 },
 ru:{
  'cart.title':'Ваша корзина',
  'dateline.events':{one:'{count} событие',few:'{count} события',many:'{count} событий',other:'{count} события'},
  'dateline.tickets':{one:'{count} билет',few:'{count} билета',many:'{count} билетов',other:'{count} билета'},
  'dateline.items':{one:'{count} товар',few:'{count} товара',many:'{count} товаров',other:'{count} товара'},
  'stage.cart':'Корзина','stage.pay':'Данные и оплата','stage.confirm':'Подтверждение','stage.done':' (готово)',
  'pay.note':'Аккаунт не нужен. Списание только после вашего подтверждения.',
  'hold.held':'Бронь {time}',
  'hold.announce':{one:'Билеты забронированы ещё на {count} минуту.',few:'Билеты забронированы ещё на {count} минуты.',many:'Билеты забронированы ещё на {count} минут.',other:'Билеты забронированы ещё на {count} минуты.'},
  'hold.expired':'Бронь истекла',
  'hold.expiredNote':'Бронь закончилась, билеты больше не зарезервированы. Оплатить всё ещё можно — сначала мы проверим наличие.',
  'tickets.wanted':'Нужно билетов','tickets.fewer':'На один билет меньше','tickets.more':'На один билет больше',
  'tickets.limit':'До {count} в заказе','tickets.each':'за билет',
  'email.tickets':'Эл. почта для билетов (необязательно)',
  'phone.mpesa':'Номер телефона M-Pesa','phone.label':'Номер телефона (необязательно)','phone.hint':'напр. 0712 345 678',
  'phone.invalid':'Введите кенийский мобильный номер, например 0712 345 678.',
  'phone.required':'Введите номер M-Pesa, на который придёт запрос оплаты.',
  'method.mpesa':'M-Pesa','method.mpesaNote':'Подтвердите запрос оплаты на телефоне. Защищено Paystack.',
  'method.card':'Карта','method.cardNote':'Visa или Mastercard. Защищено Paystack.',
  'cta.mpesa':'Перейти к оплате M-PESA в Paystack','cta.card':'Оплатить картой',
  'cta.paystack':'Перейдите к Paystack, чтобы подтвердить точную сумму.',
  'total':'Итого','total.inclusive':'Это полная сумма к оплате.',
  'save.details':'Сохранить мои данные на этом устройстве','save.forget':'Удалить сохранённые данные',
  'error.insufficientStock':'Недостаточно билетов для этого выбора. Выберите меньше.',
  'error.maxPerOrder':'В одном заказе можно купить до {count} билетов.',
  'error.holdExpired':'Бронь билетов истекла. Выберите билеты снова.',
  'error.soldOut':'Билеты этой категории только что закончились.',
  'error.limits':'Это количество вне лимитов категории.',
  'error.notSellable':'Билеты на это событие сейчас не продаются.',
  'error.changed':'Этот вариант билета только что изменился. Обновите страницу и выберите снова.',
 },
 es:{
  'cart.title':'Tu carrito',
  'dateline.events':{one:'{count} evento',other:'{count} eventos'},
  'dateline.tickets':{one:'{count} entrada',other:'{count} entradas'},
  'dateline.items':{one:'{count} artículo',other:'{count} artículos'},
  'stage.cart':'Carrito','stage.pay':'Datos y pago','stage.confirm':'Confirmar','stage.done':' (hecho)',
  'pay.note':'No necesitas cuenta. No se cobra nada hasta que apruebes el pago.',
  'hold.held':'Reservado {time}',
  'hold.announce':{one:'Tus entradas están reservadas {count} minuto más.',other:'Tus entradas están reservadas {count} minutos más.'},
  'hold.expired':'Reserva vencida',
  'hold.expiredNote':'Tu reserva terminó y estas entradas ya no están apartadas. Aún puedes pagar; primero se vuelve a comprobar la disponibilidad.',
  'tickets.wanted':'Entradas deseadas','tickets.fewer':'Una entrada menos','tickets.more':'Una entrada más',
  'tickets.limit':'Hasta {count} por pedido','tickets.each':'por entrada',
  'email.tickets':'Correo para tus entradas (opcional)',
  'phone.mpesa':'Número de teléfono M-Pesa','phone.label':'Número de teléfono (opcional)','phone.hint':'p. ej. 0712 345 678',
  'phone.invalid':'Introduce un número móvil de Kenia, como 0712 345 678.',
  'phone.required':'Introduce el número M-Pesa que recibirá la solicitud de pago.',
  'method.mpesa':'M-Pesa','method.mpesaNote':'Aprueba la solicitud de pago en tu teléfono. Protegido por Paystack.',
  'method.card':'Tarjeta','method.cardNote':'Visa o Mastercard. Protegido por Paystack.',
  'cta.mpesa':'Continuar a M-PESA en Paystack','cta.card':'Pagar con tarjeta',
  'cta.paystack':'Continúa a Paystack para aprobar el total exacto.',
  'total':'Total','total.inclusive':'Este es el importe total que pagas.',
  'save.details':'Guardar mis datos en este dispositivo','save.forget':'Olvidar mis datos guardados',
  'error.insufficientStock':'No quedan suficientes entradas para esta selección. Prueba con menos.',
  'error.maxPerOrder':'Puedes comprar hasta {count} entradas por pedido.',
  'error.holdExpired':'Tu reserva expiró. Elige tus entradas de nuevo.',
  'error.soldOut':'Esta categoría de entradas se acaba de agotar.',
  'error.limits':'Esa cantidad está fuera de los límites de esta categoría.',
  'error.notSellable':'Las entradas de este evento no están a la venta ahora.',
  'error.changed':'Esta opción de entrada acaba de cambiar. Recarga la página y elige de nuevo.',
 },
});
export type CheckoutPayKey=keyof typeof checkoutPayMessages.en;

/** Server error codes with a specific buyer message. The hold route
 * (/api/checkout/session) and Paystack ticket checkout (checkoutPaystackTicket)
 * name the same conditions differently; both sets are mapped here. */
export const ticketIssueCodes:Readonly<Record<string,{key:CheckoutPayKey;values?:Record<string,number>}>>=Object.freeze({
 // Hold route
 insufficient_stock:{key:'error.insufficientStock'},
 max_10_per_order:{key:'error.maxPerOrder',values:{count:10}},
 hold_expired:{key:'error.holdExpired'},hold_not_found:{key:'error.holdExpired'},
 tier_not_sellable:{key:'error.notSellable'},
 // Paystack ticket checkout
 insufficient_inventory:{key:'error.insufficientStock'},
 reservation_conflict:{key:'error.changed'},ticket_snapshot_conflict:{key:'error.changed'},
 // Both
 sold_out:{key:'error.soldOut'},
 below_min:{key:'error.limits'},above_max:{key:'error.limits'},
 event_not_sellable:{key:'error.notSellable'},
});

/** Owner default awaiting confirmation: at most 10 tickets in one order. */
export const MAX_TICKETS_PER_ORDER=10;

function clock(seconds:number){return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')}

/** Countdown for a server-side hold. The visible clock updates every second but
 * is hidden from assistive technology; the live region text only changes once a
 * minute and at expiry, so screen readers are not flooded. */
export function HoldPill({expiresAt,onExpire}:{expiresAt:number;onExpire?:()=>void}){
 const t=useMessages(checkoutPayMessages);
 const [now,setNow]=useState(()=>Date.now());
 const expired=useRef(false);
 useEffect(()=>{expired.current=false;setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[expiresAt]);
 const left=Math.max(0,Math.ceil((expiresAt-now)/1000));
 useEffect(()=>{if(left===0&&!expired.current){expired.current=true;onExpire?.()}},[left,onExpire]);
 const tone=left===0?'expired':left<120?'danger':'warning';
 const spoken=left===0?t('hold.expired'):t('hold.announce',{count:Math.max(1,Math.ceil(left/60))});
 return <span className={`${styles.hold} ${tone==='danger'?styles.holdDanger:tone==='expired'?styles.holdExpired:''}`} data-hold-pill data-tone={tone}>
  <span aria-hidden="true">{left===0?t('hold.expired'):t('hold.held',{time:clock(left)})}</span>
  <span className={styles.srOnly} role="status" aria-live="polite" aria-atomic="true">{spoken}</span>
 </span>;
}

type GuidedCheckoutProps={
 step:number;ticket:boolean;busy:boolean;headingRef:RefObject<HTMLHeadingElement|null>;summary:ReactNode;children:ReactNode;detailsNote?:string;
 /** One-screen ticket checkout: details and payment share a single panel. */
 single?:boolean;
 /** e.g. "1 event · 2 tickets". */
 dateline?:string;
 /** Epoch ms of the server-side hold, when the checkout session exposes one. */
 holdExpiresAt?:number|null;
 onHoldExpired?:()=>void;
};

/** Screen 2 of the paid journey: Cart (done) → Details and pay (current) → Confirm. */
export default function GuidedCheckout({step,ticket,busy,headingRef,summary,children,detailsNote,single=false,dateline,holdExpiresAt,onHoldExpired}:GuidedCheckoutProps){
 const t=useMessages(checkoutJourneyMessages),copy=useMessages(checkoutPayMessages);
 const labels=[t('details'),t(ticket?'tickets':'delivery'),t('payment')];
 const stages=[copy('stage.cart'),copy('stage.pay'),copy('stage.confirm')];
 const heading=single?copy('stage.pay'):labels[step];
 const note=single?copy('pay.note'):step===0&&detailsNote?detailsNote:t(step===0?'details.note':step===1?ticket?'tickets.note':'delivery.note':'payment.note');
 return <div className={styles.journey} data-checkout-journey>
  <div className={styles.main}>
   <div className={styles.cartHeader}>
    <div className={styles.cartHeading}><p className={styles.cartTitle}>{copy('cart.title')}</p>{dateline&&<p className={styles.dateline}>{dateline}</p>}</div>
    {typeof holdExpiresAt==='number'&&<HoldPill expiresAt={holdExpiresAt} onExpire={onHoldExpired}/>}
   </div>
   <ol className={styles.segments} aria-label={t('progress')}>{stages.map((label,index)=><li key={index} data-state={index<1?'done':index===1?'current':'future'} aria-current={index===1?'step':undefined}><span className={styles.segment} aria-hidden="true"/><span>{label}{index<1&&<span className={styles.srOnly}>{copy('stage.done')}</span>}</span></li>)}</ol>
   <header className={styles.heading}><h2 id="checkout-step-title" tabIndex={-1} ref={headingRef}>{heading}</h2><p>{note}</p></header>
   {children}
   <div className={styles.connecting} data-checkout-connection role="status" aria-live="polite" aria-atomic="true">{busy&&<><span aria-hidden="true"/>{t('waiting.note')}</>}</div>
  </div>
  {summary}
 </div>;
}
