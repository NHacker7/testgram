# Couplegram Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Couple Isolation**: Every subcollection document (`room`, `messages`, `memories`, `games`, `dailyQuestions`, `loveNotes`, `playlist`, `reports`) under `/couples/{coupleId}` is gated by the parent `/couples/{coupleId}` `members` array (size <= 2). Non-members can never read, list, create, update, or delete any couple resource.
2. **PII Isolation**: `/users/{userId}` contains user email, birthday, and personal settings; only `request.auth.uid == userId` can read or write it. List queries on `/users` are strictly denied.
3. **Invite-Only Pairing**: `/invites/{inviteCode}` forbids `list` queries so invite codes cannot be scraped. Joining a couple requires matching `coupleId` and `userB == ""` -> `userB == request.auth.uid` with `members.size() == 2`.
4. **Author & Temporal Integrity**: Messages, memories, love notes, playlist tracks, and reports enforce `senderId`/`authorId`/`addedBy`/`reporterId == request.auth.uid` and `createdAt == request.time` on creation.
5. **Terminal Game Locking**: Finished games (`status == 'finished'`) cannot be mutated back to active or altered.
6. **Path Variable Hardening & Volumetric Caps**: All document IDs match `^[a-zA-Z0-9_\-]+$` (<= 128 chars) and all strings/arrays have explicit `.size()` ceilings.

## 2. "Dirty Dozen" Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Cross-Couple Read**: User C reads `/couples/couple_AB/messages/msg_1` -> DENIED (not in `members`).
2. **PII Scrape**: User B queries `collection(db, 'users')` -> DENIED (`allow list: if false`).
3. **Cross-User Profile Read**: User B gets `/users/userA` -> DENIED (`userId != request.auth.uid`).
4. **Shadow Ghost Field on User**: User A writes `{ ...validUser, isAdmin: true }` to `/users/userA` -> DENIED (`hasOnly` rejects unknown key).
5. **Invite Code Enumeration**: User A runs `getDocs(collection(db, 'invites'))` -> DENIED (`allow list: if false`).
6. **Impersonated Chat Message**: User A writes `/couples/couple_AB/messages/m1` with `senderId: "userB"` -> DENIED (`senderId == request.auth.uid`).
7. **Forged Timestamp**: User A creates memory with backdated `createdAt` instead of `serverTimestamp()` -> DENIED (`createdAt == request.time`).
8. **Member Array Overflow**: User C updates `/couples/couple_AB` trying to append a 3rd UID to `members` -> DENIED (`members.size() <= 2` and non-member check).
9. **Mutating Finished Game**: User A updates `/couples/couple_AB/games/g1` when `existing().status == 'finished'` -> DENIED (terminal state lock).
10. **ID Poisoning**: User A writes `/couples/couple_AB/messages/<2000-char-id>` -> DENIED (`isValidId` <= 128 chars).
11. **Oversized Payload**: User A creates message with 50,000-char `content` -> DENIED (`content.size() <= 2000`).
12. **Delete Partner's Message**: User A tries to delete `/couples/couple_AB/messages/msg_by_B` -> DENIED (`existing().senderId == request.auth.uid`).
13. **Edit/Delete Partner's Wish**: User A tries to update or delete `/couples/couple_AB/wishlist/wish_by_B` -> DENIED (`existing().ownerId == request.auth.uid`).
14. **Read Partner's Private Gift Plan**: User B tries to read `/users/userA/privateGiftPlans/wish_1` -> DENIED (`isOwner(userId)` rejects non-owner).

