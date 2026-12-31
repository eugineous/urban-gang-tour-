// The general newsroom is retired. Preserve correction contact through the booking desk.
import {redirect} from 'next/navigation';
export default function Corrections(){redirect('/book?type=general');}
