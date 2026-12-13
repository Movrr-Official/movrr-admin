# Private redemption pilot

The public shop must remain disabled. The website reads the catalogue without a rider identity. The authenticated app receives an invitation ID only for an eligible invited reward. The database checks access again when processing the claim.

Admin binds confirmation to the reviewed reward terms, including the SKU and points price. If the terms change, refresh and review the reward again. The app binds each checkout and retry to the original invitation with the key `pilot:<invitation-id>:<operation-id>`. A delayed request cannot consume a replacement invitation. Older clients without this key cannot redeem pilot rewards. Each successful claim links the invitation to its fulfilment for reconciliation.

## Rollout

1. Test the mobile and Admin changes with the corresponding database revision in an isolated environment. In the mobile checkout, run `SHOP_OPERATING_BASELINE=1 node scripts/test-shop-lifecycle.cjs --pilot` against the dedicated local PostgreSQL test instance on port 55439. This fixture creates a temporary database and test roles. Never use a shared database cluster.
2. With public redemption disabled, apply `scripts/100_shop_redemption_pilot.sql` once through the approved migration process. It creates no invitations. Release the Admin and mobile changes before inviting riders.
3. Independently approve a real, funded reward and verify merchant acceptance, points price, fulfilment and refund handling. Pilot admission does not override catalogue restrictions. Seeded or demo vouchers and rewards with unsupported visibility rules cannot be used. Do not remove regional terms merely to qualify.
4. In Admin, open Rewards → Marketplace launch and redemption → Private redemption pilot. A security administrator or super administrator with security settings access can enter the rider profile UUID, select the approved reward, choose an expiry within seven days and record the reason. Verify the rider ID and points price before confirming. The invitation is in-app access only. No email or push notification is sent.
5. Check the invited rider’s refreshed catalogue against a separate, uninvited account. Only the invited reward should be labelled Pilot. Verify one real claim on an approved device, merchant fulfilment and the corresponding wallet entry. Do not use the public enable button.

## Stopping the pilot

Revoke an individual invitation in Admin. An operational hold stops new claims across the shop. Every change of shop state invalidates existing invitations, including when returning from hold to disabled. A claim already committed remains available in My Rewards. A refund or cancellation does not reinstate the invitation. Review existing fulfilments separately.

A rider may have one open invitation per reward. Each invitation allows one successful claim. A failed transaction leaves the invitation unused and replaying the same committed operation returns the original receipt. Rider and reward eligibility, inventory, price, balance and claim limits still apply. The private pilot is a scoped exception to the public launch gate and does not record public readiness evidence.
