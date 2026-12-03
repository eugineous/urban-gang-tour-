import {createHash,timingSafeEqual} from 'node:crypto';

/**
 * Constant-time scheduler secret check shared by every /api/internal/cron/*
 * route. Both sides are hashed to equal-length SHA-256 digests before the
 * compare, so neither the secret's content nor its length leaks through timing.
 * A missing secret or header never matches.
 */
export function cronSecretMatches(given:string|null|undefined,secret:string|null|undefined):boolean{
 if(!secret||!given)return false;
 const a=createHash('sha256').update(given).digest(),b=createHash('sha256').update(secret).digest();
 return timingSafeEqual(a,b);
}
