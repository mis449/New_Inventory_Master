-- Create allocated_items table
CREATE TABLE IF NOT EXISTS public.allocated_items (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  quotation_number text NOT NULL,
  item_code text NOT NULL,
  item_name text,
  requested_qty numeric DEFAULT 0,
  allocated_qty numeric DEFAULT 0,
  pending_qty numeric DEFAULT 0,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  CONSTRAINT fk_allocated_quotation FOREIGN KEY (quotation_number) REFERENCES public.quotation(quotation_no) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_allocated_item FOREIGN KEY (item_code) REFERENCES public.item("ItemCode") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Index for fast quotation lookup in Quotation Form Modal
CREATE INDEX IF NOT EXISTS idx_allocated_items_quotation_no ON public.allocated_items(quotation_number);

-- Index for fast item code lookup in Item Tracker View Allocations Modal
CREATE INDEX IF NOT EXISTS idx_allocated_items_item_code ON public.allocated_items(item_code);

-- Composite index for atomic row existence check and updates
CREATE INDEX IF NOT EXISTS idx_allocated_items_quotation_item ON public.allocated_items(quotation_number, item_code);

-- Add allocated_qty column to inventory_summary table if it does not already exist
ALTER TABLE public.inventory_summary ADD COLUMN IF NOT EXISTS allocated_qty numeric DEFAULT 0;
 