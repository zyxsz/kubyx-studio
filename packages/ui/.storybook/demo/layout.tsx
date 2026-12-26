import type * as React from "react";

/** A labelled grid, for showing every state of a component at once. */
export function States({
	columns,
	rows,
}: {
	columns: string[];
	rows: { label: string; cells: React.ReactNode[] }[];
}) {
	return (
		<table className="border-separate border-spacing-x-6 border-spacing-y-3 text-left">
			<thead>
				<tr>
					<th className="w-24" />
					{columns.map((column) => (
						<th key={column} className="text-soft text-xs font-normal">
							{column}
						</th>
					))}
				</tr>
			</thead>
			<tbody>
				{rows.map((row) => (
					<tr key={row.label}>
						<th className="text-muted-foreground text-xs font-normal">
							{row.label}
						</th>
						{row.cells.map((cell, index) => (
							<td key={columns[index]}>{cell}</td>
						))}
					</tr>
				))}
			</tbody>
		</table>
	);
}

/** Stands in for the sidebar's width. */
export function SidebarWidth({ children }: { children: React.ReactNode }) {
	return <div className="flex w-61 flex-col gap-0.5">{children}</div>;
}

const start = Date.now();
/** A moment some seconds ago, fixed when the page loads. */
export const ago = (seconds: number) => start - seconds * 1000;
