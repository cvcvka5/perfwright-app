# Adding or fixing a part

For yourself, use **Describe a part** in the app. To add a part for everyone, add one line to `src/catalog/catalog.txt`.

```
id|name|category|footprint|description|pins
74hc00|74HC00|logic|dip14|Quad 2-input NAND|1A 1B 1Y 2A 2B 2Y GND 3Y 3A 3B 4Y 4A 4B VCC
```

1. **Open the maker's datasheet.** Not a shop page and not a forum. If you cannot find one, do not add the part.
2. **Write the pins in physical order**, separated by spaces. DIP: down the left side, then up the right. Transistors: left to right with the flat or printed side towards you.
   - `~` is a pin with no connection.
   - `NAME:role` sets a role when the name does not say it. Roles: `power`, `power-out`, `power-neg`, `ground`, `in`, `out`, `io`, `passive`, `nc`.
3. **Pick a footprint.** Common ones: `dip8` (0.3 inch rows), `dip28w` (0.6 inch), `to92`, `to220`, `hdr4` (one row), `hdr2x5`, `axial4`, `radial2`, `led5`. All of them are in `footprint()` in `scripts/catalog.mjs`.
4. **Generate and test.**

   ```sh
   npm run catalog
   npm test
   npm run dev      # look at the part and its pinout
   ```

   Commit `catalog.json` too. CI checks that it matches.
5. **Link the datasheet, with the page number, in the pull request.**

The app shows how well each part was checked: `agrees-with-kicad` matches the KiCad symbol library pin by pin, `official-pinout` matches the documentation of the maker, `cross-checked` agrees with a second catalogue, `imported` comes from it, `invariants` and `package-only` passed script rules only, `varies-by-seller` is for modules sold with different pin orders.
