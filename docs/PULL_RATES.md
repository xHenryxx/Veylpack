# Pack simulation

A percentage in product information is the probability of at least one print of that grade in one simulated opening. For independent slots with grade probabilities p₁ through pₙ, it is 1 − ∏(1 − pᵢ). Sampling is with replacement inside a grade. Fixed products return the listed quantities, defaulting to one per distinct print. A confirmed regional alias adds no weight. Only resolved records belonging to the selected checklist are eligible. Missing grades are removed and the remaining slot weights are normalized.

## Reading the numbers

The Gallery gives every product containing the finish one vote. It shows the arithmetic mean of the per-opening probabilities across those products in the selected markets. Searching a checklist does not alter the draw pool. The number describes the simulated catalog, with no weighting for real-world sales or availability.

In product details, **RARITY PULL** covers that finish in the selected product. **CARD PULL** covers the hovered card in that finish. If it has k distinct prints among n eligible entries in that rarity, each slot contributes pᵢ × k/n. This counts alternate art as a separate outcome without giving extra weight to regional spellings. The chance of at least one match uses the same complement formula above. The two values collapse into **PULL** if identical. Fixed checklists guarantee the listed cards. Missing weights use the closest existing product family, or a single uniform draw among known promotional prints when no distribution is available.

## Data sources and internal classifications

* **KONAMI** indicates an explicitly documented guaranteed slot. [Maximum Gold](https://www.yugioh-card.com/en/products/mago/) specifies five gold-letter Rares and two Premium Gold Rares. This label says nothing about relative scarcity inside a grade.
* **DOC** indicates a documented single-pack distribution. For [Master Duel](https://outof.games/realms/yu-gi-oh/guides/139-how-to-best-spend-your-yu-gi-oh-master-duel-gems-on-card-packs-whats-worth-it/) the first seven slots use N/R/SR/UR weights of 55/35/7.5/2.5 percent. Slot eight uses 0/90/7.5/2.5. [Selection Packs](https://yugipedia.com/wiki/Selection_Pack) draw eight. [Secret Packs](https://yugipedia.com/wiki/Secret_Pack) draw only the four featured slots here. The four unrelated Master Pack cards, multi-purchase guarantees and pity counters are excluded.
* **EST** identifies estimates from existing community profiles.
* **SIM** identifies inferred weights, supplemental checklists, missing grades or an adapted product structure. The five-card OCG model uses the [Basic Pack](https://yugipedia.com/wiki/Basic_Pack) family as a reference. It starts with three common slots, a fourth slot with a 20 percent Super chance and a final weighted slot. These are assumptions across eras. Promos and very small sets can use a single draw. A partial checklist cannot reproduce missing prints or physical box collation.

The same slot model is used in the opener and the info panel. A grade on a Master Duel card does not define a physical foil treatment. Estimates for incomplete products are conditional on their resolved checklists. They cannot establish real commercial odds.

## Checklist reconciliation

Use [Konami's Gaia the Dragon Champion listing](https://www.db.yugioh-card.com/yugiohdb/card_search.action?cid=4043&ope=2&request_locale=en) as a regional example. Legend of Blue Eyes White Dragon contains 126 unique positions. Gaia appears once as Secret Rare. By contrast, the [Terminal Revenge checklist](https://yugipedia.com/wiki/Set_Card_Lists%3ABattles_of_Legend%3A_Terminal_Revenge_%28TCG-EN%29) lists Genex Ally Birdman twice with different numbers. Preserve both. When artwork mapping is unknown the viewer still offers the available illustrations without asserting which one was packed.

The 4.1 check covered 47,586 TCG entries, 53,868 OCG entries and 17,581 Master Duel entries. All 63 finishes had a positive per-opening chance. The source TCG data had 44,992 rows before reconciliation and 43,221 after it, before the supplemental merge. The checks preserved 74 additional same-card, same-finish variants and 770 extra copies in product quantities. These figures describe the resolved checklists. They exclude unmatched source records.
