// Stable SEN product slugs are the join key. All calculations use integer US cents.
const header = ["Product ID", "Product name", "USD price"];
export function priceSheet(items) {
  const cell = value => '"' + String(value).replace(/^[=+\-@\t\r]/,"'$&").replaceAll('"','""') + '"';
  return "\uFEFF" + [header, ...items.map(i=>[i.id, i.name, ""])].map(r=>r.map(cell).join(",")).join("\r\n") + "\r\n";
}

export function readPrices(input, ids) {
  const lines = input.replace(/^\uFEFF/,"").split(/\r?\n/).filter(s=>s.trim());
  const delim = lines[0]?.includes(";") ? ";" : ",";
  const seen = new Set();
  const prices = new Map();
  const cells = line => {
    const result=[];
    let value="", quoted=false;
    for(let i=0;i<line.length;i++) {
      if(line[i]==='"') {
        if(quoted && line[i+1]==='"') { value+='"'; i++; }
        else quoted=!quoted;
      } else if(line[i]===delim && !quoted) { result.push(value.trim()); value=""; }
      else value+=line[i];
    }
    if(quoted) throw Error("Check the quotation marks in the CSV.");
    result.push(value.trim());
    return result;
  };
  if(!lines.length || cells(lines[0]).join("|")!==header.join("|")) throw Error("Use the three columns in the Waqia price template.");
  for(let i=1;i<lines.length;i++) {
    const row=cells(lines[i]);
    const [id,,usd]=row;
    if(row.length!==3 || !ids.has(id) || seen.has(id)) throw Error(`Line ${i+1} has an unknown or duplicate product ID or missing column.`);
    seen.add(id);
    if(!usd)continue;
    if(!/^\d{1,8}(\.\d{1,2})?$/.test(usd) || !Number(usd)) throw Error(`Use a positive USD amount with at most two decimal places on line ${i+1}.`);
    prices.set(id,Math.round(Number(usd)*100));
  }
  return prices;
}
