# Al Attara delivery locations

The checkout uses the English district names already present in SEN. The thana
picker includes upazilas and metropolitan stations so a delivery address can
use a familiar local name. It is a shipping directory, not a record of police
jurisdiction. Customer lookups run locally in the browser.

The district and upazila names are adapted from
[Bangladesh Complete Geo Data](https://github.com/Frabbi727/bangladesh-complete-geo-data)
by Frabbi727. Additional locality names were checked against the
[Bangladesh Data directory](https://www.bddata.org/db/Thanas_%28Police_Stations%29_List)
and [administrative changes reported by bdnews24](https://bdnews24.com/bangladesh/c5c8a5f73047).

Update the list in `lib/attara/delivery.ts` when delivery areas change. Run
`node --test tests/attara-checkout.test.mts` to verify district coverage,
valid district and thana pairs, and preservation of free-form addresses.
Existing saved addresses retain their original spelling.

## MIT license for the source dataset

Copyright (c) Frabbi727, Bangladesh Complete Geo Data contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
