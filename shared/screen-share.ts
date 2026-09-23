export type ShareLease={participantId:string;name:string;claimId:string;expiresAt:number;published?:boolean};
export type ShareAction={action:'state'|'claim'|'renew'|'published'|'release';claimId?:string;takeoverFrom?:string};
export type ShareLayout='screen'|'balanced'|'conversation';
export function shareConflict(lease:ShareLease|null,participantId:string,takeoverFrom?:string){return !!lease&&lease.participantId!==participantId&&lease.claimId!==takeoverFrom;}
export function ownsShare(lease:ShareLease|null,participantId:string,claimId?:string){return !!lease&&lease.participantId===participantId&&lease.claimId===claimId;}
