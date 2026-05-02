import type { Receipt } from "@orcs-to/core";
import { strings } from "../lib/strings";
import { Card } from "./ui/card";

function fmtDate(d: Date): string {
  return d.toISOString().slice(0, 19).replace("T", " ");
}

export function ReceiptPanel({ receipt }: { receipt: Receipt }) {
  return (
    <Card title={strings.missionDetail.receipt}>
      <div className="space-y-4 text-sm">
        <section>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-ink-500">
            {strings.receipts.plan}
          </h3>
          <ol className="list-inside list-decimal space-y-0.5 text-ink-700">
            {receipt.plan.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </section>

        <section>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-ink-500">
            {strings.receipts.actions}
          </h3>
          <ul className="space-y-1 text-ink-700">
            {receipt.actions.map((a) => (
              <li
                key={`${a.kind}-${a.at.toISOString()}-${a.ref ?? ""}`}
                className="font-mono text-xs text-ink-600"
              >
                <span className="text-ink-400">{fmtDate(a.at)}</span>{" "}
                <span className="text-ink-700">[{a.kind}]</span> {a.summary}
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-ink-500">
            {strings.receipts.costs}
          </h3>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-ink-700 md:grid-cols-3">
            <div>
              <dt className="text-ink-500">model in</dt>
              <dd className="font-mono">{receipt.costs.modelTokensInput} tok</dd>
            </div>
            <div>
              <dt className="text-ink-500">model out</dt>
              <dd className="font-mono">{receipt.costs.modelTokensOutput} tok</dd>
            </div>
            <div>
              <dt className="text-ink-500">tool calls</dt>
              <dd className="font-mono">{receipt.costs.toolCalls}</dd>
            </div>
            <div>
              <dt className="text-ink-500">sandbox</dt>
              <dd className="font-mono">{receipt.costs.sandboxSeconds}s</dd>
            </div>
            <div>
              <dt className="text-ink-500">storage</dt>
              <dd className="font-mono">{receipt.costs.storageBytes} B</dd>
            </div>
            <div>
              <dt className="text-ink-500">total</dt>
              <dd className="font-mono font-semibold">${receipt.costs.totalUsd.toFixed(2)}</dd>
            </div>
          </dl>
        </section>

        <section>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-ink-500">
            {strings.receipts.approvals}
          </h3>
          {receipt.approvalIds.length === 0 ? (
            <p className="text-xs text-ink-500">None.</p>
          ) : (
            <ul className="font-mono text-xs text-ink-600">
              {receipt.approvalIds.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-ink-500">
            {strings.receipts.finalAnswer}
          </h3>
          <p className="text-ink-800">{receipt.finalAnswer}</p>
        </section>
      </div>
    </Card>
  );
}
