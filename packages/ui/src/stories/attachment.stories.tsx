import { IconArrowRotateClockwise } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconArrowRotateClockwise";
import { IconCrossMedium } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCrossMedium";
import { IconExclamationTriangle } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconExclamationTriangle";
import { IconFilePdf } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconFilePdf";
import { IconFileText } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconFileText";
import { IconFileZip } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconFileZip";
import { IconPaperclip1 } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPaperclip1";
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentGroup,
  AttachmentMedia,
  AttachmentTitle,
  AttachmentTrigger,
} from "@chef/ui/components/attachment";
import { Spinner } from "@chef/ui/components/spinner";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState, type ComponentProps, type ReactNode } from "react";
import { expect, userEvent, within } from "storybook/test";

const photo = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#c7d2fe"/><circle cx="28" cy="12" r="5" fill="#fde68a"/><path d="M0 40 14 20l10 12 6-6 10 14z" fill="#6366f1"/></svg>',
)}`;

type AttachedFile = {
  name: string;
  size: string;
  media: ReactNode;
  image?: boolean;
};

const initialFiles: AttachedFile[] = [
  { name: "quarterly-report.pdf", size: "PDF · 2.4 MB", media: <IconFilePdf /> },
  {
    name: "team-photo.png",
    size: "PNG · 840 KB",
    media: <img src={photo} alt="" />,
    image: true,
  },
  { name: "assets.zip", size: "ZIP · 12.1 MB", media: <IconFileZip /> },
];

type LayoutProps = Pick<ComponentProps<typeof Attachment>, "size" | "orientation">;

function Composer({ size, orientation }: LayoutProps) {
  const [files, setFiles] = useState(initialFiles);
  const [previewing, setPreviewing] = useState<string | null>(null);

  return (
    <div className="flex w-[28rem] flex-col gap-3">
      <AttachmentGroup role="list" aria-label="Attached files">
        {files.map((file) => (
          <Attachment
            key={file.name}
            role="listitem"
            aria-label={file.name}
            size={size}
            orientation={orientation}
          >
            <AttachmentMedia variant={file.image ? "image" : "icon"}>{file.media}</AttachmentMedia>
            <AttachmentContent>
              <AttachmentTitle>{file.name}</AttachmentTitle>
              <AttachmentDescription>{file.size}</AttachmentDescription>
            </AttachmentContent>
            <AttachmentTrigger
              aria-label={`Open ${file.name}`}
              onClick={() => setPreviewing(file.name)}
            />
            <AttachmentActions>
              <AttachmentAction
                aria-label={`Remove ${file.name}`}
                onClick={() => {
                  setFiles((current) => current.filter((item) => item.name !== file.name));
                  setPreviewing((current) => (current === file.name ? null : current));
                }}
              >
                <IconCrossMedium />
              </AttachmentAction>
            </AttachmentActions>
          </Attachment>
        ))}
      </AttachmentGroup>
      <p role="status" className="text-sm text-muted-foreground">
        {files.length === 0
          ? "No files attached"
          : `${files.length} ${files.length === 1 ? "file" : "files"} attached`}
      </p>
      <p className="text-sm">{previewing ? `Previewing ${previewing}` : "Nothing open"}</p>
    </div>
  );
}

const meta = {
  title: "Primitives/Attachment",
  component: Attachment,
  args: { size: "default", orientation: "horizontal" },
  argTypes: {
    size: { control: "select", options: ["default", "sm", "xs"] },
    orientation: { control: "select", options: ["horizontal", "vertical"] },
    state: { control: false },
  },
  render: ({ size, orientation }) => <Composer size={size} orientation={orientation} />,
} satisfies Meta<typeof Attachment>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Composing: Story = {
  play: async ({ canvas }) => {
    const list = canvas.getByRole("list", { name: "Attached files" });
    await expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    await expect(canvas.getByRole("status")).toHaveTextContent("3 files attached");

    await userEvent.click(canvas.getByRole("button", { name: "Open quarterly-report.pdf" }));
    await expect(canvas.getByText("Previewing quarterly-report.pdf")).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "Remove quarterly-report.pdf" }));
    await expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    await expect(within(list).queryByRole("listitem", { name: "quarterly-report.pdf" })).toBeNull();
    await expect(canvas.getByRole("status")).toHaveTextContent("2 files attached");
    await expect(canvas.getByText("Nothing open")).toBeVisible();

    await userEvent.tab();
    await expect(canvas.getByRole("button", { name: "Open team-photo.png" })).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole("button", { name: "Remove team-photo.png" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    await expect(within(list).getByRole("listitem", { name: "assets.zip" })).toBeVisible();
    await expect(canvas.getByRole("status")).toHaveTextContent("1 file attached");

    await userEvent.click(canvas.getByRole("button", { name: "Remove assets.zip" }));
    await expect(within(list).queryAllByRole("listitem")).toHaveLength(0);
    await expect(canvas.getByRole("status")).toHaveTextContent("No files attached");
  },
};

export const Vertical: Story = { args: { orientation: "vertical" } };

export const Small: Story = { args: { size: "sm" } };

export const States: Story = {
  render: ({ size, orientation }) => (
    <div className="flex w-80 flex-col gap-3">
      <Attachment state="idle" size={size} orientation={orientation}>
        <AttachmentMedia>
          <IconPaperclip1 />
        </AttachmentMedia>
        <AttachmentContent>
          <AttachmentTitle>Add a file</AttachmentTitle>
          <AttachmentDescription>PDF, PNG or ZIP up to 20 MB</AttachmentDescription>
        </AttachmentContent>
      </Attachment>
      <Attachment state="uploading" size={size} orientation={orientation}>
        <AttachmentMedia>
          <Spinner aria-label="Uploading" />
        </AttachmentMedia>
        <AttachmentContent>
          <AttachmentTitle>meeting-notes.txt</AttachmentTitle>
          <AttachmentDescription>Uploading · 45%</AttachmentDescription>
        </AttachmentContent>
      </Attachment>
      <Attachment state="processing" size={size} orientation={orientation}>
        <AttachmentMedia variant="image">
          <img src={photo} alt="" />
        </AttachmentMedia>
        <AttachmentContent>
          <AttachmentTitle>team-photo.png</AttachmentTitle>
          <AttachmentDescription>Processing</AttachmentDescription>
        </AttachmentContent>
      </Attachment>
      <Attachment state="error" size={size} orientation={orientation}>
        <AttachmentMedia>
          <IconExclamationTriangle />
        </AttachmentMedia>
        <AttachmentContent>
          <AttachmentTitle>archive.zip</AttachmentTitle>
          <AttachmentDescription>Upload failed. File is too large.</AttachmentDescription>
        </AttachmentContent>
        <AttachmentActions>
          <AttachmentAction aria-label="Retry archive.zip">
            <IconArrowRotateClockwise />
          </AttachmentAction>
        </AttachmentActions>
      </Attachment>
      <Attachment state="done" size={size} orientation={orientation}>
        <AttachmentMedia>
          <IconFileText />
        </AttachmentMedia>
        <AttachmentContent>
          <AttachmentTitle>meeting-notes.txt</AttachmentTitle>
          <AttachmentDescription>TXT · 4 KB</AttachmentDescription>
        </AttachmentContent>
      </Attachment>
    </div>
  ),
};
