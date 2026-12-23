import {createSubscriptionHandler} from '../server/push-notifications.mjs';
const handler=createSubscriptionHandler();
export const GET=handler;
export const POST=handler;
