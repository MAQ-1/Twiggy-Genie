import { Step, Steps } from "fumadocs-ui/components/steps";
import { Tab, Tabs } from "fumadocs-ui/components/tabs";
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from "fumadocs-ui/layouts/docs/page";
import defaults from "fumadocs-ui/mdx";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { source } from "../source";
import { Tool } from "../tool";

type Props = { params: Promise<{ slug?: string[] }> };
async function find({ params }: Props) {
  return source.getPage((await params).slug) ?? notFound();
}

export const dynamicParams = false;
export function generateStaticParams() {
  return source.generateParams();
}
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { title, description } = (await find(props)).data;
  return { title: title + " · Twiggy docs", description };
}

export default async function Page(props: Props) {
  const { data } = await find(props);
  const { body: Body, toc } = await data.load();
  return (
    <DocsPage toc={toc}>
      <DocsTitle>{data.title}</DocsTitle>
      <DocsDescription>{data.description}</DocsDescription>
      <DocsBody>
        <Body components={{ ...defaults, Step, Steps, Tab, Tabs, Tool }} />
      </DocsBody>
    </DocsPage>
  );
}
